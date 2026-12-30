import * as XLSX from 'xlsx';
import { supabase } from '../supabaseClient.js';
import {
  evaluateEligibility,
  normalizeFormLevel,
  type EligibilityCategory,
  type FormLevel,
  type SubjectOutcome,
} from '../shared/lmsLogic.ts';
import type {
  DashboardSummary,
  ParsedPreviewRow,
  StudentRecord,
  UploadedFileRecord,
} from '../shared/types.ts';
import type { FilterParams } from './api.ts';

interface JoinedExamRow {
  id: string;
  user_id: string;
  student_id: string;
  class_id: string | null;
  source_file_id: string | null;
  exam_session: string;
  bm_raw: string;
  bm_numeric: number | null;
  bm_grade: string;
  bm_status: SubjectOutcome;
  sejarah_raw: string;
  sejarah_numeric: number | null;
  sejarah_grade: string;
  sejarah_status: SubjectOutcome;
  has_th: boolean;
  th_subjects: string[] | null;
  layak_category: EligibilityCategory;
  layak_status: string;
  notes: string;
  updated_at: string;
  students: {
    id: string;
    student_name: string;
    ic_number: string;
    form_level: FormLevel;
    class_name: string;
    notes: string;
  } | null;
}

interface UploadedFileRow {
  id: string;
  user_id: string;
  original_name: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  exam_session: string;
  form_level: FormLevel | 'Mixed';
  extracted_count: number;
  created_at: string;
}

function formatSupabaseError(error: { message?: string; code?: string }, context: string): Error {
  const msg = error.message || 'Unknown database error';
  if (
    error.code === '42P01' ||
    msg.toLowerCase().includes('could not find the table') ||
    msg.toLowerCase().includes('does not exist')
  ) {
    return new Error(
      'Database tables are not set up yet. Run supabase/schema.sql in your Supabase SQL Editor and refresh.'
    );
  }
  return new Error(`${context}: ${msg}`);
}

async function requireSessionUser() {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    throw new Error('Your session has expired. Please sign in again.');
  }
  return data.user;
}

function mapExamRow(row: JoinedExamRow, displayName: string): StudentRecord {
  const st = row.students;
  return {
    // Use student_id as the primary record key for updates/deletes; exam_record id stored in id?
    // Keep student_id inside a dedicated map? Better: store exam record id on `id` and studentId in notes? No, let's keep `id` = student_id cleanly via 1:1 lookup or extend lookup!
    id: `${row.id}::${row.student_id}`,
    studentName: st?.student_name || 'Unknown Student',
    icNumber: st?.ic_number || '',
    formLevel: st?.form_level || 'Tingkatan 4',
    className: st?.class_name || '',
    examSession: row.exam_session,
    bmRaw: row.bm_raw,
    bmNumeric: row.bm_numeric === null ? null : Number(row.bm_numeric),
    bmGrade: row.bm_grade,
    bmOutcome: row.bm_status,
    sejarahRaw: row.sejarah_raw,
    sejarahNumeric: row.sejarah_numeric === null ? null : Number(row.sejarah_numeric),
    sejarahGrade: row.sejarah_grade,
    sejarahOutcome: row.sejarah_status,
    eligibilityCategory: row.layak_category,
    eligibilityLabel: row.layak_status,
    hasTH: row.has_th,
    thSubjects: Array.isArray(row.th_subjects) ? row.th_subjects : [],
    notes: row.notes || st?.notes || '',
    sourceFileId: row.source_file_id,
    createdBy: row.user_id,
    createdByName: displayName,
    updatedAt: row.updated_at,
  };
}

function splitCompositeId(compositeId: string): { examId: string; studentId: string } {
  const parts = compositeId.split('::');
  if (parts.length === 2 && parts[0] && parts[1]) {
    return { examId: parts[0], studentId: parts[1] };
  }
  return { examId: compositeId, studentId: compositeId };
}

async function ensureClassId(userId: string, formLevel: FormLevel, className: string): Promise<string> {
  const cleanName = className.trim().slice(0, 60);
  const { data: upserted, error } = await supabase
    .from('classes')
    .upsert(
      { user_id: userId, form_level: formLevel, class_name: cleanName },
      { onConflict: 'user_id,form_level,class_name' }
    )
    .select('id')
    .single();

  if (error || !upserted) {
    throw formatSupabaseError(error || {}, 'Failed to save class');
  }
  return upserted.id as string;
}

export function filterStudentRecords(students: StudentRecord[], filters: FilterParams): StudentRecord[] {
  const search = (filters.search || '').trim().toLowerCase();
  return students.filter((s) => {
    if (filters.form && filters.form !== 'all' && s.formLevel !== filters.form) return false;
    if (filters.className && filters.className !== 'all' && s.className !== filters.className) return false;
    if (filters.session && filters.session !== 'all' && s.examSession !== filters.session) return false;
    if (filters.status && filters.status !== 'all') {
      if (filters.status === 'TH_ONLY' && !s.hasTH) return false;
      else if (filters.status === 'TIDAK_LAYAK_ALL' && s.eligibilityCategory === 'LAYAK') return false;
      else if (
        filters.status !== 'TH_ONLY' &&
        filters.status !== 'TIDAK_LAYAK_ALL' &&
        s.eligibilityCategory !== filters.status
      ) {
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

export function computeDashboardSummary(
  allStudents: StudentRecord[],
  filtered: StudentRecord[]
): DashboardSummary {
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

  const classes = Array.from(new Set(allStudents.map((s) => s.className))).sort((a, b) =>
    a.localeCompare(b)
  );
  const sessions = Array.from(new Set(allStudents.map((s) => s.examSession))).sort((a, b) =>
    a.localeCompare(b)
  );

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

function sanitizeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const supabaseDb = {
  async fetchAllStudents(userDisplayName: string): Promise<StudentRecord[]> {
    const user = await requireSessionUser();
    const { data, error } = await supabase
      .from('examination_records')
      .select(
        `
        id, user_id, student_id, class_id, source_file_id, exam_session,
        bm_raw, bm_numeric, bm_grade, bm_status,
        sejarah_raw, sejarah_numeric, sejarah_grade, sejarah_status,
        has_th, th_subjects, layak_category, layak_status, notes, updated_at,
        students ( id, student_name, ic_number, form_level, class_name, notes )
      `
      )
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false });

    if (error) {
      throw formatSupabaseError(error, 'Failed to load examination records');
    }

    const rows = (data ?? []) as unknown as JoinedExamRow[];
    return rows
      .map((r) => mapExamRow(r, userDisplayName))
      .sort((a, b) => a.className.localeCompare(b.className) || a.studentName.localeCompare(b.studentName));
  },

  async createStudent(payload: {
    studentName: string;
    icNumber: string;
    formLevel: FormLevel;
    className: string;
    examSession: string;
    bmRaw: string;
    sejarahRaw: string;
    notes: string;
    sourceFileId?: string | null;
  }): Promise<void> {
    const user = await requireSessionUser();
    const className = payload.className.trim().slice(0, 60);
    const formLevel = normalizeFormLevel(payload.formLevel, className);
    const classId = await ensureClassId(user.id, formLevel, className);
    const evaluation = evaluateEligibility(payload.bmRaw, payload.sejarahRaw);

    const { data: student, error: studentError } = await supabase
      .from('students')
      .insert({
        user_id: user.id,
        class_id: classId,
        student_name: payload.studentName.trim().slice(0, 120),
        ic_number: payload.icNumber.trim().slice(0, 32),
        form_level: formLevel,
        class_name: className,
        notes: payload.notes.trim().slice(0, 240),
      })
      .select('id')
      .single();

    if (studentError || !student) {
      throw formatSupabaseError(studentError || {}, 'Failed to create student');
    }

    const { error: examError } = await supabase.from('examination_records').insert({
      user_id: user.id,
      student_id: student.id,
      class_id: classId,
      source_file_id: payload.sourceFileId ?? null,
      exam_session: payload.examSession.trim().slice(0, 80) || 'PPT 2026',
      bm_raw: evaluation.bm.raw,
      bm_numeric: evaluation.bm.numeric,
      bm_grade: evaluation.bm.grade,
      bm_status: evaluation.bm.outcome,
      sejarah_raw: evaluation.sejarah.raw,
      sejarah_numeric: evaluation.sejarah.numeric,
      sejarah_grade: evaluation.sejarah.grade,
      sejarah_status: evaluation.sejarah.outcome,
      has_th: evaluation.hasTH,
      th_subjects: evaluation.thSubjects,
      layak_category: evaluation.category,
      layak_status: evaluation.label,
      notes: payload.notes.trim().slice(0, 240),
    });

    if (examError) {
      throw formatSupabaseError(examError, 'Failed to create examination record');
    }
  },

  async updateStudent(
    compositeId: string,
    payload: {
      studentName: string;
      icNumber: string;
      formLevel: FormLevel;
      className: string;
      examSession: string;
      bmRaw: string;
      sejarahRaw: string;
      notes: string;
    }
  ): Promise<void> {
    const user = await requireSessionUser();
    const { examId, studentId } = splitCompositeId(compositeId);
    const className = payload.className.trim().slice(0, 60);
    const formLevel = normalizeFormLevel(payload.formLevel, className);
    const classId = await ensureClassId(user.id, formLevel, className);
    const evaluation = evaluateEligibility(payload.bmRaw, payload.sejarahRaw);

    const { error: studentError } = await supabase
      .from('students')
      .update({
        class_id: classId,
        student_name: payload.studentName.trim().slice(0, 120),
        ic_number: payload.icNumber.trim().slice(0, 32),
        form_level: formLevel,
        class_name: className,
        notes: payload.notes.trim().slice(0, 240),
      })
      .eq('id', studentId)
      .eq('user_id', user.id);

    if (studentError) {
      throw formatSupabaseError(studentError, 'Failed to update student');
    }

    const { error: examError } = await supabase
      .from('examination_records')
      .update({
        class_id: classId,
        exam_session: payload.examSession.trim().slice(0, 80) || 'PPT 2026',
        bm_raw: evaluation.bm.raw,
        bm_numeric: evaluation.bm.numeric,
        bm_grade: evaluation.bm.grade,
        bm_status: evaluation.bm.outcome,
        sejarah_raw: evaluation.sejarah.raw,
        sejarah_numeric: evaluation.sejarah.numeric,
        sejarah_grade: evaluation.sejarah.grade,
        sejarah_status: evaluation.sejarah.outcome,
        has_th: evaluation.hasTH,
        th_subjects: evaluation.thSubjects,
        layak_category: evaluation.category,
        layak_status: evaluation.label,
        notes: payload.notes.trim().slice(0, 240),
      })
      .eq('id', examId)
      .eq('user_id', user.id);

    if (examError) {
      throw formatSupabaseError(examError, 'Failed to update examination record');
    }
  },

  async deleteStudent(compositeId: string): Promise<void> {
    const user = await requireSessionUser();
    const { studentId } = splitCompositeId(compositeId);
    // Deleting the student cascades to examination_records
    const { error } = await supabase
      .from('students')
      .delete()
      .eq('id', studentId)
      .eq('user_id', user.id);

    if (error) {
      throw formatSupabaseError(error, 'Failed to delete student record');
    }
  },

  async batchSaveStudents(
    rows: ParsedPreviewRow[],
    sourceFileId: string | null
  ): Promise<number> {
    const user = await requireSessionUser();
    const validRows = rows.filter((r) => r.studentName.trim().length > 0);
    if (validRows.length === 0) return 0;

    // 1. Upsert unique classes first
    const classIdCache = new Map<string, string>();
    for (const r of validRows) {
      const cls = (r.className || '4 Bestari').trim().slice(0, 60);
      const frm = normalizeFormLevel(r.formLevel, cls);
      const key = `${frm}::${cls}`;
      if (!classIdCache.has(key)) {
        const cid = await ensureClassId(user.id, frm, cls);
        classIdCache.set(key, cid);
      }
    }

    // 2. Insert students in bulk
    const studentInserts = validRows.map((r) => {
      const cls = (r.className || '4 Bestari').trim().slice(0, 60);
      const frm = normalizeFormLevel(r.formLevel, cls);
      return {
        user_id: user.id,
        class_id: classIdCache.get(`${frm}::${cls}`) ?? null,
        student_name: r.studentName.trim().slice(0, 120),
        ic_number: (r.icNumber || '').trim().slice(0, 32),
        form_level: frm,
        class_name: cls,
        notes: (r.notes || '').trim().slice(0, 240),
      };
    });

    const { data: insertedStudents, error: studentErr } = await supabase
      .from('students')
      .insert(studentInserts)
      .select('id');

    if (studentErr || !insertedStudents) {
      throw formatSupabaseError(studentErr || {}, 'Failed to insert student records');
    }

    // 3. Insert matching examination_records
    const examInserts = validRows.map((r, idx) => {
      const cls = (r.className || '4 Bestari').trim().slice(0, 60);
      const frm = normalizeFormLevel(r.formLevel, cls);
      const ev = evaluateEligibility(r.bmRaw, r.sejarahRaw);
      return {
        user_id: user.id,
        student_id: insertedStudents[idx]!.id,
        class_id: classIdCache.get(`${frm}::${cls}`) ?? null,
        source_file_id: sourceFileId,
        exam_session: (r.examSession || 'PPT 2026').trim().slice(0, 80),
        bm_raw: ev.bm.raw,
        bm_numeric: ev.bm.numeric,
        bm_grade: ev.bm.grade,
        bm_status: ev.bm.outcome,
        sejarah_raw: ev.sejarah.raw,
        sejarah_numeric: ev.sejarah.numeric,
        sejarah_grade: ev.sejarah.grade,
        sejarah_status: ev.sejarah.outcome,
        has_th: ev.hasTH,
        th_subjects: ev.thSubjects,
        layak_category: ev.category,
        layak_status: ev.label,
        notes: (r.notes || '').trim().slice(0, 240),
      };
    });

    const { error: examErr } = await supabase.from('examination_records').insert(examInserts);
    if (examErr) {
      throw formatSupabaseError(examErr, 'Failed to insert examination records');
    }

    if (sourceFileId) {
      await supabase
        .from('uploaded_files')
        .update({ extracted_count: validRows.length })
        .eq('id', sourceFileId)
        .eq('user_id', user.id);
    }

    return validRows.length;
  },

  async seedSampleCohort(): Promise<number> {
    const samples: ParsedPreviewRow[] = [
      { tempId: '1', studentName: 'Muhammad Irfan bin Zulkifli', icNumber: '090214-10-1123', formLevel: 'Tingkatan 5', className: '5 Amanah', examSession: 'Percubaan SPM 2026', bmRaw: '86', sejarahRaw: '82', notes: 'Prestasi cemerlang' },
      { tempId: '2', studentName: 'Nurul Izzah binti Mohd Salleh', icNumber: '090518-14-0624', formLevel: 'Tingkatan 5', className: '5 Amanah', examSession: 'Percubaan SPM 2026', bmRaw: '91', sejarahRaw: '78', notes: '' },
      { tempId: '3', studentName: 'Tan Wei Jie', icNumber: '090803-07-0451', formLevel: 'Tingkatan 5', className: '5 Amanah', examSession: 'Percubaan SPM 2026', bmRaw: '64', sejarahRaw: '71', notes: '' },
      { tempId: '4', studentName: 'Aina Sofea binti Kamal', icNumber: '090927-10-0988', formLevel: 'Tingkatan 5', className: '5 Amanah', examSession: 'Percubaan SPM 2026', bmRaw: '73', sejarahRaw: '36', notes: 'Program bimbingan Sejarah' },
      { tempId: '5', studentName: 'Siti Hajar binti Ahmad', icNumber: '090111-01-0342', formLevel: 'Tingkatan 5', className: '5 Cekal', examSession: 'Percubaan SPM 2026', bmRaw: '52', sejarahRaw: '45', notes: '' },
      { tempId: '6', studentName: 'Arjun A/L Muthu', icNumber: '090624-08-0917', formLevel: 'Tingkatan 5', className: '5 Cekal', examSession: 'Percubaan SPM 2026', bmRaw: '38', sejarahRaw: '44', notes: 'Kelas pemulihan BM' },
      { tempId: '7', studentName: 'Lim Mei Ling', icNumber: '091109-14-0226', formLevel: 'Tingkatan 5', className: '5 Cekal', examSession: 'Percubaan SPM 2026', bmRaw: 'B+', sejarahRaw: 'TH', notes: 'Tidak hadir kertas Sejarah' },
      { tempId: '8', studentName: 'Hafizul Hakim bin Omar', icNumber: '090330-03-0775', formLevel: 'Tingkatan 5', className: '5 Cekal', examSession: 'Percubaan SPM 2026', bmRaw: 'G', sejarahRaw: '28', notes: 'Intervensi berfokus kedua subjek' },
      { tempId: '9', studentName: 'Daniel Chua Ming', icNumber: '091015-10-1409', formLevel: 'Tingkatan 5', className: '5 Jaya', examSession: 'Percubaan SPM 2026', bmRaw: 'TH', sejarahRaw: 'TH', notes: 'Surat cuti hospital' },
      { tempId: '10', studentName: 'Farah Diana binti Azhar', icNumber: '090708-06-0518', formLevel: 'Tingkatan 5', className: '5 Jaya', examSession: 'Percubaan SPM 2026', bmRaw: '58', sejarahRaw: '61', notes: '' },
      { tempId: '11', studentName: 'Adam Iskandar bin Nizam', icNumber: '100219-10-0811', formLevel: 'Tingkatan 4', className: '4 Bestari', examSession: 'PPT 2026', bmRaw: '84', sejarahRaw: '76', notes: '' },
      { tempId: '12', studentName: 'Priya A/P Ganesan', icNumber: '100422-14-0394', formLevel: 'Tingkatan 4', className: '4 Bestari', examSession: 'PPT 2026', bmRaw: 'A-', sejarahRaw: 'B', notes: '' },
      { tempId: '13', studentName: 'Wong Ka Chun', icNumber: '100905-07-1129', formLevel: 'Tingkatan 4', className: '4 Bestari', examSession: 'PPT 2026', bmRaw: '49', sejarahRaw: '39', notes: 'Hampir lulus Sejarah' },
      { tempId: '14', studentName: 'Balqis Humaira binti Fadzil', icNumber: '100612-02-0648', formLevel: 'Tingkatan 4', className: '4 Cerdik', examSession: 'PPT 2026', bmRaw: '67', sejarahRaw: '55', notes: '' },
      { tempId: '15', studentName: 'Amirul Aiman bin Ismail', icNumber: '100129-05-0933', formLevel: 'Tingkatan 4', className: '4 Cerdik', examSession: 'PPT 2026', bmRaw: 'TH', sejarahRaw: '42', notes: 'Tidak hadir BM Kertas 1 & 2' },
      { tempId: '16', studentName: 'Nur Syafiqah binti Roslan', icNumber: '100814-10-0552', formLevel: 'Tingkatan 4', className: '4 Cerdik', examSession: 'PPT 2026', bmRaw: '31', sejarahRaw: 'TH', notes: 'Sesi kaunseling & kehadiran' },
    ];
    return this.batchSaveStudents(samples, null);
  },

  async listUploadedFiles(displayName: string): Promise<UploadedFileRecord[]> {
    const user = await requireSessionUser();
    const { data, error } = await supabase
      .from('uploaded_files')
      .select('id, user_id, original_name, storage_path, mime_type, size_bytes, exam_session, form_level, extracted_count, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      throw formatSupabaseError(error, 'Failed to load uploaded files');
    }

    return ((data ?? []) as UploadedFileRow[]).map((f) => ({
      id: f.id,
      originalName: f.original_name,
      storedName: f.storage_path,
      mimeType: f.mime_type,
      sizeBytes: Number(f.size_bytes),
      examSession: f.exam_session,
      formLevel: f.form_level,
      extractedCount: f.extracted_count,
      uploadedBy: f.user_id,
      uploadedByName: displayName,
      uploadedAt: f.created_at,
    }));
  },

  async saveUploadedFileMetadataAndStorage(
    file: File,
    examSession: string,
    formLevel: FormLevel | 'Mixed',
    extractedCount: number,
    displayName: string
  ): Promise<UploadedFileRecord> {
    const user = await requireSessionUser();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
    const storagePath = `${user.id}/${crypto.randomUUID()}-${safeName}`;

    // Upload raw attachment to private Supabase Storage bucket 'app-files'
    const { error: uploadErr } = await supabase.storage
      .from('app-files')
      .upload(storagePath, file, {
        contentType: file.type || 'application/octet-stream',
        upsert: false,
      });

    if (uploadErr) {
      throw new Error(`Storage upload failed (bucket 'app-files'): ${uploadErr.message}`);
    }

    const { data, error: metaErr } = await supabase
      .from('uploaded_files')
      .insert({
        user_id: user.id,
        original_name: file.name.slice(0, 180),
        storage_path: storagePath,
        mime_type: file.type || 'application/octet-stream',
        size_bytes: file.size,
        exam_session: examSession.slice(0, 80) || 'PPT 2026',
        form_level: formLevel,
        extracted_count: extractedCount,
      })
      .select('id, user_id, original_name, storage_path, mime_type, size_bytes, exam_session, form_level, extracted_count, created_at')
      .single();

    if (metaErr || !data) {
      // Best-effort cleanup so no orphan file remains in bucket
      await supabase.storage.from('app-files').remove([storagePath]);
      throw formatSupabaseError(metaErr || {}, 'Failed to save file metadata');
    }

    const row = data as UploadedFileRow;
    return {
      id: row.id,
      originalName: row.original_name,
      storedName: row.storage_path,
      mimeType: row.mime_type,
      sizeBytes: Number(row.size_bytes),
      examSession: row.exam_session,
      formLevel: row.form_level,
      extractedCount: row.extracted_count,
      uploadedBy: row.user_id,
      uploadedByName: displayName,
      uploadedAt: row.created_at,
    };
  },

  async downloadUploadedFile(storagePath: string, originalName: string): Promise<void> {
    await requireSessionUser();
    const { data, error } = await supabase.storage.from('app-files').download(storagePath);
    if (error || !data) {
      throw new Error(`Unable to download file: ${error?.message || 'File not found'}`);
    }
    triggerBlobDownload(data, originalName);
  },

  async deleteUploadedFile(id: string, storagePath: string): Promise<void> {
    const user = await requireSessionUser();
    await supabase.storage.from('app-files').remove([storagePath]);
    const { error } = await supabase
      .from('uploaded_files')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id);

    if (error) {
      throw formatSupabaseError(error, 'Failed to delete uploaded file record');
    }
  },

  exportCsv(students: StudentRecord[]): void {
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
    students.forEach((s, idx) => {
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
    const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    triggerBlobDownload(blob, 'semakan-lms-export.csv');
  },

  exportExcel(students: StudentRecord[]): void {
    const rows = students.map((s, idx) => ({
      'Bil': idx + 1,
      'Nama Murid': s.studentName,
      'No. KP / ID': s.icNumber,
      'Tingkatan': s.formLevel,
      'Kelas': s.className,
      'Sesi Peperiksaan': s.examSession,
      'Markah/Gred BM': s.bmRaw,
      'Gred BM': s.bmGrade,
      'Status BM': s.bmOutcome,
      'Markah/Gred Sejarah': s.sejarahRaw,
      'Gred Sejarah': s.sejarahGrade,
      'Status Sejarah': s.sejarahOutcome,
      'Status LMS': s.eligibilityLabel,
      'Ada TH': s.hasTH ? `Ya (${s.thSubjects.join(', ')})` : 'Tidak',
      'Catatan': s.notes,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Semakan LMS');
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
    triggerBlobDownload(
      new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      'semakan-lms-export.xlsx'
    );
  },

  downloadTemplate(): void {
    const rows = [
      {
        'NAMA MURID': 'AHMAD DANIAL BIN HAKIM',
        'NO. KP': '090412-10-1231',
        'TINGKATAN': 'Tingkatan 5',
        'KELAS': '5 Amanah',
        'SESI PEPERIKSAAN': 'Percubaan SPM 2026',
        'BAHASA MELAYU': 78,
        'SEJARAH': 64,
        'CATATAN': '',
      },
      {
        'NAMA MURID': 'NUR AISYAH BINTI RAZAK',
        'NO. KP': '090821-14-0842',
        'TINGKATAN': 'Tingkatan 5',
        'KELAS': '5 Amanah',
        'SESI PEPERIKSAAN': 'Percubaan SPM 2026',
        'BAHASA MELAYU': 'B+',
        'SEJARAH': 35,
        'CATATAN': 'Perlu kelas tambahan Sejarah',
      },
      {
        'NAMA MURID': 'KAVITHA A/P SUBRAMANIAM',
        'NO. KP': '091103-08-0516',
        'TINGKATAN': 'Tingkatan 5',
        'KELAS': '5 Cekal',
        'SESI PEPERIKSAAN': 'Percubaan SPM 2026',
        'BAHASA MELAYU': 'TH',
        'SEJARAH': 'TH',
        'CATATAN': 'Sakit - sijil cuti perubatan',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template LMS');
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
    triggerBlobDownload(
      new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      'template-markah-lms.xlsx'
    );
  },
};
