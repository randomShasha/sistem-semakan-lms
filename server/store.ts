import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { FormLevel, UserRole } from '../src/shared/lmsLogic.ts';
import type { AuthUser, StudentRecord, UploadedFileRecord } from '../src/shared/types.ts';

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

export interface DatabaseState {
  users: StoredUser[];
  students: StudentRecord[];
  files: UploadedFileRecord[];
}

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const FILES_DIR = path.resolve(DATA_DIR, 'app-files');
const DB_FILE = path.resolve(DATA_DIR, 'store.json');

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(FILES_DIR)) {
    fs.mkdirSync(FILES_DIR, { recursive: true });
  }
}

export function loadDb(): DatabaseState {
  ensureDirs();
  if (!fs.existsSync(DB_FILE)) {
    const initial: DatabaseState = { users: [], students: [], files: [] };
    saveDb(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<DatabaseState>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      students: Array.isArray(parsed.students) ? parsed.students : [],
      files: Array.isArray(parsed.files) ? parsed.files : [],
    };
  } catch {
    return { users: [], students: [], files: [] };
  }
}

export function saveDb(state: DatabaseState): void {
  ensureDirs();
  const tmpFile = `${DB_FILE}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function toPublicUser(user: StoredUser): AuthUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

export function upsertExternalUser(profile: {
  id: string;
  email: string;
  name: string;
}): StoredUser {
  const db = loadDb();
  const cleanEmail = profile.email.trim().toLowerCase();
  const existing = db.users.find((u) => u.id === profile.id || u.email === cleanEmail);

  if (existing) {
    let changed = false;
    if (existing.id !== profile.id) {
      existing.id = profile.id;
      changed = true;
    }
    if (profile.name && existing.name !== profile.name) {
      existing.name = profile.name;
      changed = true;
    }
    if (changed) saveDb(db);
    return existing;
  }

  const hasAdmin = db.users.some((u) => u.role === 'admin');
  const created: StoredUser = {
    id: profile.id,
    name: profile.name || cleanEmail.split('@')[0] || 'Staff Member',
    email: cleanEmail,
    role: hasAdmin ? 'teacher' : 'admin',
    salt: '',
    passwordHash: '',
    createdAt: new Date().toISOString(),
  };
  db.users.push(created);
  saveDb(db);
  return created;
}

export function hashPassword(password: string, existingSalt?: string): { salt: string; passwordHash: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, passwordHash: hash };
}

export function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  const computed = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (computed.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(computed, storedBuf);
}

interface TokenPayload {
  uid: string;
  role: UserRole;
  exp: number;
}

export function createSessionToken(user: StoredUser): string {
  const payload: TokenPayload = {
    uid: user.id,
    role: user.role,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, sig] = parts;
  if (!encodedPayload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf-8')) as TokenPayload;
    if (!payload.uid || !payload.exp || payload.exp < Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function resolvePrivateFilePath(storedName: string): string {
  ensureDirs();
  // Strip any path segments before resolving and verify strict containment
  const safeBase = path.basename(storedName);
  const resolved = path.resolve(FILES_DIR, safeBase);
  if (!resolved.startsWith(FILES_DIR + path.sep)) {
    throw new Error('Invalid file path.');
  }
  return resolved;
}

export function savePrivateFile(originalName: string, buffer: Buffer): { storedName: string; ext: string } {
  ensureDirs();
  const allowedExts = new Set(['.pdf', '.xlsx', '.xls', '.csv', '.png', '.jpg', '.jpeg']);
  const rawExt = path.extname(originalName).toLowerCase();
  const ext = allowedExts.has(rawExt) ? rawExt : '.bin';
  const storedName = `${crypto.randomUUID()}${ext}`;
  const fullPath = resolvePrivateFilePath(storedName);
  fs.writeFileSync(fullPath, buffer);
  return { storedName, ext };
}

export function deletePrivateFile(storedName: string): void {
  try {
    const fullPath = resolvePrivateFilePath(storedName);
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  } catch {
    // Ignore missing file on disk
  }
}

export function sanitizeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function validateFormLevel(input: unknown): FormLevel {
  return input === 'Tingkatan 5' ? 'Tingkatan 5' : 'Tingkatan 4';
}
