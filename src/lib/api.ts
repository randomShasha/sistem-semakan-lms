import type { FormLevel, UserRole } from '../shared/lmsLogic.ts';
import type {
  AuthUser,
  DashboardSummary,
  ParsedPreviewRow,
  StudentRecord,
  UploadedFileRecord,
} from '../shared/types.ts';

let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  if (!(options.body instanceof FormData) && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errData = (await res.json()) as { error?: string };
      if (errData.error) message = errData.error;
    } catch {
      // Keep status fallback message
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export interface FilterParams {
  form?: string;
  className?: string;
  session?: string;
  status?: string;
  search?: string;
}

function toQueryString(params: FilterParams): string {
  const sp = new URLSearchParams();
  if (params.form && params.form !== 'all') sp.set('form', params.form);
  if (params.className && params.className !== 'all') sp.set('className', params.className);
  if (params.session && params.session !== 'all') sp.set('session', params.session);
  if (params.status && params.status !== 'all') sp.set('status', params.status);
  if (params.search?.trim()) sp.set('search', params.search.trim());
  const str = sp.toString();
  return str ? `?${str}` : '';
}

async function downloadWithAuth(url: string, fallbackFilename: string): Promise<void> {
  const headers = new Headers();
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  const res = await fetch(url, { headers });
  if (!res.ok) {
    let message = `Download failed (${res.status})`;
    try {
      const errData = (await res.json()) as { error?: string };
      if (errData.error) message = errData.error;
    } catch {
      // Ignore
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = fallbackFilename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

export const api = {
  authStatus: () => request<{ hasAdmin: boolean; totalUsers: number }>('/api/auth/status'),

  register: (payload: { name: string; email: string; password: string }) =>
    request<{ token: string; user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  me: () => request<{ user: AuthUser }>('/api/auth/me'),

  listUsers: () => request<{ users: AuthUser[] }>('/api/users'),

  updateUserRole: (id: string, role: UserRole) =>
    request<{ user: AuthUser }>(`/api/users/${encodeURIComponent(id)}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),

  getSummary: (filters: FilterParams) =>
    request<DashboardSummary>(`/api/dashboard/summary${toQueryString(filters)}`),

  listStudents: (filters: FilterParams) =>
    request<{ students: StudentRecord[] }>(`/api/students${toQueryString(filters)}`),

  createStudent: (payload: {
    studentName: string;
    icNumber: string;
    formLevel: FormLevel;
    className: string;
    examSession: string;
    bmRaw: string;
    sejarahRaw: string;
    notes: string;
  }) =>
    request<{ student: StudentRecord }>('/api/students', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateStudent: (
    id: string,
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
  ) =>
    request<{ student: StudentRecord }>(`/api/students/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteStudent: (id: string) =>
    request<{ ok: boolean }>(`/api/students/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  batchSaveStudents: (rows: ParsedPreviewRow[], sourceFileId: string | null) =>
    request<{ savedCount: number; students: StudentRecord[] }>('/api/students/batch', {
      method: 'POST',
      body: JSON.stringify({ rows, sourceFileId }),
    }),

  seedSampleData: () =>
    request<{ savedCount: number }>('/api/students/seed-sample', {
      method: 'POST',
    }),

  parseUpload: (formData: FormData) =>
    request<{ file: UploadedFileRecord; rows: ParsedPreviewRow[] }>('/api/uploads/parse', {
      method: 'POST',
      body: formData,
    }),

  listFiles: () => request<{ files: UploadedFileRecord[] }>('/api/files'),

  deleteFile: (id: string) =>
    request<{ ok: boolean }>(`/api/files/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  downloadFile: (id: string, filename: string) =>
    downloadWithAuth(`/api/files/${encodeURIComponent(id)}/download`, filename),

  exportCsv: (filters: FilterParams) =>
    downloadWithAuth(`/api/export/csv${toQueryString(filters)}`, 'semakan-lms-export.csv'),

  exportExcel: (filters: FilterParams) =>
    downloadWithAuth(`/api/export/xlsx${toQueryString(filters)}`, 'semakan-lms-export.xlsx'),

  downloadTemplate: () =>
    downloadWithAuth('/api/export/template', 'template-markah-lms.xlsx'),
};
