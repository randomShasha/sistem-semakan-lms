import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { supabase } from './src/supabaseClient.js';
import { evaluateEligibility, normalizeFormLevel, type FormLevel } from './src/shared/lmsLogic.ts';
import type { DashboardSummary, StudentRecord } from './src/shared/types.ts';
import {
  buildSampleTemplateBuffer,
  buildStudentsExcelBuffer,
  parseMarkSheetWithGemini,
} from './server/parser.ts';
import {
  createSessionToken,
  deletePrivateFile,
  hashPassword,
  loadDb,
  resolvePrivateFilePath,
  sanitizeCsvCell,
  saveDb,
  savePrivateFile,
  toPublicUser,
  upsertExternalUser,
  verifyPassword,
  type StoredUser,
} from './server/store.ts';

interface AuthenticatedRequest extends Request {
  currentUser?: StoredUser;
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

app.disable('x-powered-by');
app.use(express.json({ limit: '4mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  try {
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user || !data.user.email) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }

    const meta = (data.user.user_metadata || {}) as { full_name?: string; name?: string };
    const displayName = (meta.full_name || meta.name || data.user.email.split('@')[0] || 'Staff Member').trim();

    req.currentUser = upsertExternalUser({
      id: data.user.id,
      email: data.user.email,
      name: displayName,
    });
    next();
  } catch {
    res.status(401).json({ error: 'Unable to verify session. Please sign in again.' });
  }
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.currentUser || req.currentUser.role !== 'admin') {
    res.status(403).json({ error: 'Admin permission required for this action.' });
    return;
  }
  next();
}

function buildStudentRecord(
  input: {
    id?: string;
    studentName: string;
    icNumber?: string;
    formLevel?: string;
    className: string;
    examSession: string;
    bmRaw: string | number;
    sejarahRaw: string | number;
    notes?: string;
    sourceFileId?: string | null;
  },
  actor: StoredUser
): StudentRecord {
  const className = String(input.className || '').trim().slice(0, 60);
  const formLevel = normalizeFormLevel(input.formLevel, className);
  const evaluation = evaluateEligibility(input.bmRaw, input.sejarahRaw);

  return {
    id: input.id || crypto.randomUUID(),
    studentName: String(input.studentName || '').trim().slice(0, 120),
    icNumber: String(input.icNumber || '').trim().slice(0, 32),
    formLevel,
    className,
    examSession: String(input.examSession || 'PPT 2026').trim().slice(0, 80),
    bmRaw: evaluation.bm.raw,
    bmNumeric: evaluation.bm.numeric,
    bmGrade: evaluation.bm.grade,
    bmOutcome: evaluation.bm.outcome,
    sejarahRaw: evaluation.sejarah.raw,
    sejarahNumeric: evaluation.sejarah.numeric,
    sejarahGrade: evaluation.sejarah.grade,
    sejarahOutcome: evaluation.sejarah.outcome,
    eligibilityCategory: evaluation.category,
    eligibilityLabel: evaluation.label,
    hasTH: evaluation.hasTH,
    thSubjects: evaluation.thSubjects,
    notes: String(input.notes || '').trim().slice(0, 240),
    sourceFileId: input.sourceFileId ?? null,
    createdBy: actor.id,
    createdByName: actor.name,
    updatedAt: new Date().toISOString(),
  };
}

function filterStudents(
  students: StudentRecord[],
  query: Request['query']
): StudentRecord[] {
  const form = typeof query.form === 'string' ? query.form : '';
  const className = typeof query.className === 'string' ? query.className : '';
  const session = typeof query.session === 'string' ? query.session : '';
  const status = typeof query.status === 'string' ? query.status : '';
  const search = typeof query.search === 'string' ? query.search.trim().toLowerCase() : '';

  return students.filter((s) => {
    if (form && form !== 'all' && s.formLevel !== form) return false;
    if (className && className !== 'all' && s.className !== className) return false;
    if (session && session !== 'all' && s.examSession !== session) return false;
    if (status && status !== 'all') {
      if (status === 'TH_ONLY') {
        if (!s.hasTH) return false;
      } else if (status === 'TIDAK_LAYAK_ALL') {
        if (s.eligibilityCategory === 'LAYAK') return false;
      } else if (s.eligibilityCategory !== status) {
        return false;
      }
    }
    if (search) {
      const hay = `${s.studentName} ${s.icNumber} ${s.className} ${s.formLevel} ${s.examSession} ${s.eligibilityLabel} ${s.notes}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });
}

function computeSummary(allStudents: StudentRecord[], filtered: StudentRecord[]): DashboardSummary {
  const total = filtered.length;
  let layak = 0;
  let tidakLayak1 = 0;
  let tidakLayak2 = 0;
  let thCount = 0;
  let thBM = 0;
  let thSejarah = 0;
  let thBoth = 0;

  const classMap = new Map<
    string,
    {
      className: string;
      formLevel: FormLevel;
      total: number;
      layak: number;
      tidakLayak1: number;
      tidakLayak2: number;
      thCount: number;
      bmPass: number;
      sejarahPass: number;
    }
  >();

  for (const s of filtered) {
    if (s.eligibilityCategory === 'LAYAK') layak += 1;
    else if (s.eligibilityCategory === 'TIDAK_LAYAK_1') tidakLayak1 += 1;
    else tidakLayak2 += 1;

    const bmTH = s.bmOutcome === 'TH';
    const sejTH = s.sejarahOutcome === 'TH';
    if (bmTH || sejTH) thCount += 1;
    if (bmTH) thBM += 1;
    if (sejTH) thSejarah += 1;
    if (bmTH && sejTH) thBoth += 1;

    const key = `${s.formLevel}::${s.className}`;
    const existing = classMap.get(key) || {
      className: s.className,
      formLevel: s.formLevel,
      total: 0,
      layak: 0,
      tidakLayak1: 0,
      tidakLayak2: 0,
      thCount: 0,
      bmPass: 0,
      sejarahPass: 0,
    };
    existing.total += 1;
    if (s.eligibilityCategory === 'LAYAK') existing.layak += 1;
    else if (s.eligibilityCategory === 'TIDAK_LAYAK_1') existing.tidakLayak1 += 1;
    else existing.tidakLayak2 += 1;
    if (bmTH || sejTH) existing.thCount += 1;
    if (s.bmOutcome === 'Lulus') existing.bmPass += 1;
    if (s.sejarahOutcome === 'Lulus') existing.sejarahPass += 1;
    classMap.set(key, existing);
  }

  const byClass = Array.from(classMap.values())
    .map((c) => ({
      ...c,
      passRate: c.total > 0 ? Math.round((c.layak / c.total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => a.className.localeCompare(b.className));

  const classes = Array.from(new Set(allStudents.map((s) => s.className))).sort((a, b) => a.localeCompare(b));
  const sessions = Array.from(new Set(allStudents.map((s) => s.examSession))).sort((a, b) => a.localeCompare(b));

  return {
    total,
    layak,
    tidakLayak1,
    tidakLayak2,
    tidakLayakTotal: tidakLayak1 + tidakLayak2,
    thCount,
    thBM,
    thSejarah,
    thBoth,
    passRate: total > 0 ? Math.round((layak / total) * 1000) / 10 : 0,
    byClass,
    classes,
    sessions,
  };
}

// --- Auth Routes ---
app.get('/api/auth/status', (_req, res) => {
  const db = loadDb();
  const hasAdmin = db.users.some((u) => u.role === 'admin');
  res.json({ hasAdmin, totalUsers: db.users.length });
});

app.post('/api/auth/register', (req, res) => {
  const { name, email, password } = req.body ?? {};
  const cleanName = typeof name === 'string' ? name.trim().slice(0, 80) : '';
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase().slice(0, 120) : '';
  const cleanPassword = typeof password === 'string' ? password : '';

  if (cleanName.length < 2) {
    res.status(400).json({ error: 'Please enter your full name.' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (cleanPassword.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }

  const db = loadDb();
  if (db.users.some((u) => u.email === cleanEmail)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const hasAdmin = db.users.some((u) => u.role === 'admin');
  const { salt, passwordHash } = hashPassword(cleanPassword);
  const newUser: StoredUser = {
    id: crypto.randomUUID(),
    name: cleanName,
    email: cleanEmail,
    role: hasAdmin ? 'teacher' : 'admin',
    salt,
    passwordHash,
    createdAt: new Date().toISOString(),
  };

  db.users.push(newUser);
  saveDb(db);

  const token = createSessionToken(newUser);
  res.status(201).json({ token, user: toPublicUser(newUser) });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body ?? {};
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const cleanPassword = typeof password === 'string' ? password : '';

  if (!cleanEmail || !cleanPassword) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const db = loadDb();
  const user = db.users.find((u) => u.email === cleanEmail);
  if (!user || !verifyPassword(cleanPassword, user.salt, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const token = createSessionToken(user);
  res.json({ token, user: toPublicUser(user) });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: toPublicUser(req.currentUser!) });
});

// --- Admin User Management ---
app.get('/api/users', requireAuth, requireAdmin, (_req, res) => {
  const db = loadDb();
  res.json({ users: db.users.map(toPublicUser) });
});

app.patch('/api/users/:id/role', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const targetId = String(req.params.id);
  const role = req.body?.role;
  if (role !== 'admin' && role !== 'teacher') {
    res.status(400).json({ error: 'Invalid role. Expected admin or teacher.' });
    return;
  }

  const db = loadDb();
  const target = db.users.find((u) => u.id === targetId);
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (target.id === req.currentUser!.id && role !== 'admin') {
    const adminCount = db.users.filter((u) => u.role === 'admin').length;
    if (adminCount <= 1) {
      res.status(400).json({ error: 'At least one admin account must remain active.' });
      return;
    }
  }
  target.role = role;
  saveDb(db);
  res.json({ user: toPublicUser(target) });
});

// --- Student & Dashboard Routes ---
app.get('/api/dashboard/summary', requireAuth, (req, res) => {
  const db = loadDb();
  const filtered = filterStudents(db.students, req.query);
  res.json(computeSummary(db.students, filtered));
});

app.get('/api/students', requireAuth, (req, res) => {
  const db = loadDb();
  const filtered = filterStudents(db.students, req.query).sort((a, b) =>
    a.className.localeCompare(b.className) || a.studentName.localeCompare(b.studentName)
  );
  res.json({ students: filtered });
});

app.post('/api/students', requireAuth, (req: AuthenticatedRequest, res) => {
  const body = req.body ?? {};
  if (!body.studentName || !body.className) {
    res.status(400).json({ error: 'Student name and class name are required.' });
    return;
  }

  const db = loadDb();
  const record = buildStudentRecord(
    {
      studentName: body.studentName,
      icNumber: body.icNumber,
      formLevel: body.formLevel,
      className: body.className,
      examSession: body.examSession || 'PPT 2026',
      bmRaw: body.bmRaw,
      sejarahRaw: body.sejarahRaw,
      notes: body.notes,
    },
    req.currentUser!
  );

  db.students.unshift(record);
  saveDb(db);
  res.status(201).json({ student: record });
});

app.post('/api/students/batch', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  const sourceFileId = typeof req.body?.sourceFileId === 'string' ? req.body.sourceFileId : null;

  if (rows.length === 0) {
    res.status(400).json({ error: 'No student records provided to save.' });
    return;
  }
  if (rows.length > 1000) {
    res.status(400).json({ error: 'Maximum 1,000 records per batch import.' });
    return;
  }

  const db = loadDb();
  const saved: StudentRecord[] = [];
  for (const row of rows) {
    if (!row || typeof row.studentName !== 'string' || !row.studentName.trim()) continue;
    const record = buildStudentRecord(
      {
        studentName: row.studentName,
        icNumber: row.icNumber,
        formLevel: row.formLevel,
        className: row.className || '4 Bestari',
        examSession: row.examSession || 'PPT 2026',
        bmRaw: row.bmRaw,
        sejarahRaw: row.sejarahRaw,
        notes: row.notes,
        sourceFileId,
      },
      req.currentUser!
    );
    saved.push(record);
  }

  db.students = [...saved, ...db.students];

  if (sourceFileId) {
    const fileRec = db.files.find((f) => f.id === sourceFileId);
    if (fileRec) {
      fileRec.extractedCount = saved.length;
    }
  }

  saveDb(db);
  res.status(201).json({ savedCount: saved.length, students: saved });
});

app.put('/api/students/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const body = req.body ?? {};
  const db = loadDb();
  const idx = db.students.findIndex((s) => s.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const existing = db.students[idx]!;
  if (!body.studentName || !body.className) {
    res.status(400).json({ error: 'Student name and class name are required.' });
    return;
  }

  const updated = buildStudentRecord(
    {
      id: existing.id,
      studentName: body.studentName,
      icNumber: body.icNumber ?? existing.icNumber,
      formLevel: body.formLevel ?? existing.formLevel,
      className: body.className,
      examSession: body.examSession ?? existing.examSession,
      bmRaw: body.bmRaw,
      sejarahRaw: body.sejarahRaw,
      notes: body.notes ?? existing.notes,
      sourceFileId: existing.sourceFileId,
    },
    req.currentUser!
  );
  // Preserve original creator
  updated.createdBy = existing.createdBy;
  updated.createdByName = existing.createdByName;

  db.students[idx] = updated;
  saveDb(db);
  res.json({ student: updated });
});

app.delete('/api/students/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const db = loadDb();
  const existing = db.students.find((s) => s.id === id);
  if (!existing) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }
  if (req.currentUser!.role !== 'admin' && existing.createdBy !== req.currentUser!.id) {
    res.status(403).json({ error: 'Only admins or the record creator can delete this entry.' });
    return;
  }
  db.students = db.students.filter((s) => s.id !== id);
  saveDb(db);
  res.json({ ok: true });
});

// Explicit user-triggered sample Malaysian cohort loader for quick exploration
app.post('/api/students/seed-sample', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDb();
  const samples: Array<{
    studentName: string;
    icNumber: string;
    formLevel: FormLevel;
    className: string;
    examSession: string;
    bmRaw: string;
    sejarahRaw: string;
    notes: string;
  }> = [
    { studentName: 'Muhammad Irfan bin Zulkifli', icNumber: '090214-10-1123', formLevel: 'Tingkatan 5', className: '5 Amanah', examSession: 'Percubaan SPM 2026', bmRaw: '86', sejarahRaw: '82', notes: 'Prestasi cemerlang' },
    { studentName: 'Nurul Izzah binti Mohd Salleh', icNumber: '090518-14-0624', formLevel: 'Tingkatan 5', className: '5 Amanah', examSession: 'Percubaan SPM 2026', bmRaw: '91', sejarahRaw: '78', notes: '' },
    { studentName: 'Tan Wei Jie', icNumber: '090803-07-0451', formLevel: 'Tingkatan 5', className: '5 Amanah', examSession: 'Percubaan SPM 2026', bmRaw: '64', sejarahRaw: '71', notes: '' },
    { studentName: 'Aina Sofea binti Kamal', icNumber: '090927-10-0988', formLevel: 'Tingkatan 5', className: '5 Amanah', examSession: 'Percubaan SPM 2026', bmRaw: '73', sejarahRaw: '36', notes: 'Program bimbingan Sejarah' },
    { studentName: 'Siti Hajar binti Ahmad', icNumber: '090111-01-0342', formLevel: 'Tingkatan 5', className: '5 Cekal', examSession: 'Percubaan SPM 2026', bmRaw: '52', sejarahRaw: '45', notes: '' },
    { studentName: 'Arjun A/L Muthu', icNumber: '090624-08-0917', formLevel: 'Tingkatan 5', className: '5 Cekal', examSession: 'Percubaan SPM 2026', bmRaw: '38', sejarahRaw: '44', notes: 'Kelas pemulihan BM' },
    { studentName: 'Lim Mei Ling', icNumber: '091109-14-0226', formLevel: 'Tingkatan 5', className: '5 Cekal', examSession: 'Percubaan SPM 2026', bmRaw: 'B+', sejarahRaw: 'TH', notes: 'Tidak hadir kertas Sejarah' },
    { studentName: 'Hafizul Hakim bin Omar', icNumber: '090330-03-0775', formLevel: 'Tingkatan 5', className: '5 Cekal', examSession: 'Percubaan SPM 2026', bmRaw: 'G', sejarahRaw: '28', notes: 'Intervensi berfokus kedua subjek' },
    { studentName: 'Daniel Chua Ming', icNumber: '091015-10-1409', formLevel: 'Tingkatan 5', className: '5 Jaya', examSession: 'Percubaan SPM 2026', bmRaw: 'TH', sejarahRaw: 'TH', notes: 'Surat cuti hospital' },
    { studentName: 'Farah Diana binti Azhar', icNumber: '090708-06-0518', formLevel: 'Tingkatan 5', className: '5 Jaya', examSession: 'Percubaan SPM 2026', bmRaw: '58', sejarahRaw: '61', notes: '' },
    { studentName: 'Adam Iskandar bin Nizam', icNumber: '100219-10-0811', formLevel: 'Tingkatan 4', className: '4 Bestari', examSession: 'PPT 2026', bmRaw: '84', sejarahRaw: '76', notes: '' },
    { studentName: 'Priya A/P Ganesan', icNumber: '100422-14-0394', formLevel: 'Tingkatan 4', className: '4 Bestari', examSession: 'PPT 2026', bmRaw: 'A-', sejarahRaw: 'B', notes: '' },
    { studentName: 'Wong Ka Chun', icNumber: '100905-07-1129', formLevel: 'Tingkatan 4', className: '4 Bestari', examSession: 'PPT 2026', bmRaw: '49', sejarahRaw: '39', notes: 'Hampir lulus Sejarah' },
    { studentName: 'Balqis Humaira binti Fadzil', icNumber: '100612-02-0648', formLevel: 'Tingkatan 4', className: '4 Cerdik', examSession: 'PPT 2026', bmRaw: '67', sejarahRaw: '55', notes: '' },
    { studentName: 'Amirul Aiman bin Ismail', icNumber: '100129-05-0933', formLevel: 'Tingkatan 4', className: '4 Cerdik', examSession: 'PPT 2026', bmRaw: 'TH', sejarahRaw: '42', notes: 'Tidak hadir BM Kertas 1 & 2' },
    { studentName: 'Nur Syafiqah binti Roslan', icNumber: '100814-10-0552', formLevel: 'Tingkatan 4', className: '4 Cerdik', examSession: 'PPT 2026', bmRaw: '31', sejarahRaw: 'TH', notes: 'Sesi kaunseling & kehadiran' },
  ];

  const created = samples.map((s) => buildStudentRecord(s, req.currentUser!));
  db.students = [...created, ...db.students];
  saveDb(db);
  res.status(201).json({ savedCount: created.length });
});

// --- Smart File Upload & Private Vault (app-files) ---
app.post('/api/uploads/parse', requireAuth, upload.single('file'), async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Please select a PDF, Excel, CSV, or image mark sheet to upload.' });
      return;
    }

    const originalName = path.basename(req.file.originalname).slice(0, 140);
    const defaultForm = normalizeFormLevel(String(req.body?.defaultForm || 'Tingkatan 5'));
    const defaultClass = String(req.body?.defaultClass || '').trim().slice(0, 60);
    const defaultSession = String(req.body?.defaultSession || 'Percubaan SPM 2026').trim().slice(0, 80);

    const rows = await parseMarkSheetWithGemini(req.file.buffer, originalName, req.file.mimetype || 'application/octet-stream', {
      defaultForm,
      defaultClass,
      defaultSession,
    });

    // Save raw file to private app-files directory only after successful parsing
    const { storedName } = savePrivateFile(originalName, req.file.buffer);
    const forms = new Set(rows.map((r) => r.formLevel));
    const resolvedForm: FormLevel | 'Mixed' =
      forms.size > 1 ? 'Mixed' : forms.size === 1 ? Array.from(forms)[0]! : defaultForm;

    const fileRecord = {
      id: crypto.randomUUID(),
      originalName,
      storedName,
      mimeType: req.file.mimetype || 'application/octet-stream',
      sizeBytes: req.file.size,
      examSession: defaultSession,
      formLevel: resolvedForm,
      extractedCount: rows.length,
      uploadedBy: req.currentUser!.id,
      uploadedByName: req.currentUser!.name,
      uploadedAt: new Date().toISOString(),
    };

    const db = loadDb();
    db.files.unshift(fileRecord);
    saveDb(db);

    res.json({ file: fileRecord, rows });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to process the uploaded file.';
    res.status(422).json({ error: message });
  }
});

app.get('/api/files', requireAuth, (_req, res) => {
  const db = loadDb();
  res.json({ files: db.files });
});

app.get('/api/files/:id/download', requireAuth, (req, res) => {
  const id = String(req.params.id);
  const db = loadDb();
  const fileRec = db.files.find((f) => f.id === id);
  if (!fileRec) {
    res.status(404).json({ error: 'Attachment not found.' });
    return;
  }
  try {
    const fullPath = resolvePrivateFilePath(fileRec.storedName);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Stored file is unavailable.' });
      return;
    }
    res.download(fullPath, fileRec.originalName);
  } catch {
    res.status(400).json({ error: 'Invalid attachment reference.' });
  }
});

app.delete('/api/files/:id', requireAuth, requireAdmin, (req, res) => {
  const id = String(req.params.id);
  const db = loadDb();
  const fileRec = db.files.find((f) => f.id === id);
  if (!fileRec) {
    res.status(404).json({ error: 'Attachment not found.' });
    return;
  }
  deletePrivateFile(fileRec.storedName);
  db.files = db.files.filter((f) => f.id !== id);
  saveDb(db);
  res.json({ ok: true });
});

// --- Export & Template Routes ---
app.get('/api/export/csv', requireAuth, (req, res) => {
  const db = loadDb();
  const filtered = filterStudents(db.students, req.query).sort((a, b) =>
    a.className.localeCompare(b.className) || a.studentName.localeCompare(b.studentName)
  );
  const header = [
    'Bil',
    'Nama Murid',
    'No. KP / ID',
    'Tingkatan',
    'Kelas',
    'Sesi Peperiksaan',
    'Markah/Gred BM',
    'Gred BM',
    'Status BM',
    'Markah/Gred Sejarah',
    'Gred Sejarah',
    'Status Sejarah',
    'Status LMS',
    'Ada TH',
    'Catatan',
  ];
  const lines = [header.map(sanitizeCsvCell).join(',')];
  filtered.forEach((s, idx) => {
    lines.push(
      [
        idx + 1,
        s.studentName,
        s.icNumber,
        s.formLevel,
        s.className,
        s.examSession,
        s.bmRaw,
        s.bmGrade,
        s.bmOutcome,
        s.sejarahRaw,
        s.sejarahGrade,
        s.sejarahOutcome,
        s.eligibilityLabel,
        s.hasTH ? `Ya (${s.thSubjects.join(' & ')})` : 'Tidak',
        s.notes,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
  });

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="semakan-lms-export.csv"');
  res.send(`\uFEFF${lines.join('\n')}`);
});

app.get('/api/export/xlsx', requireAuth, (req, res) => {
  const db = loadDb();
  const filtered = filterStudents(db.students, req.query).sort((a, b) =>
    a.className.localeCompare(b.className) || a.studentName.localeCompare(b.studentName)
  );
  const buffer = buildStudentsExcelBuffer(filtered);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="semakan-lms-export.xlsx"');
  res.send(buffer);
});

app.get('/api/export/template', requireAuth, (_req, res) => {
  const buffer = buildSampleTemplateBuffer();
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="template-markah-lms.xlsx"');
  res.send(buffer);
});

async function startServer(): Promise<void> {
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) {
          next();
          return;
        }
        const patched = result.code.replace(
          /async\s+connect\s*\(\s*handlers\s*\)\s*\{/,
          'async connect(handlers) { return;'
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sistem Semakan LMS server running on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
