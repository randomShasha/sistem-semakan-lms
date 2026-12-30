import type { EligibilityCategory, FormLevel, SubjectOutcome, UserRole } from './lmsLogic.ts';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

export interface StudentRecord {
  id: string;
  studentName: string;
  icNumber: string;
  formLevel: FormLevel;
  className: string;
  examSession: string;
  bmRaw: string;
  bmNumeric: number | null;
  bmGrade: string;
  bmOutcome: SubjectOutcome;
  sejarahRaw: string;
  sejarahNumeric: number | null;
  sejarahGrade: string;
  sejarahOutcome: SubjectOutcome;
  eligibilityCategory: EligibilityCategory;
  eligibilityLabel: string;
  hasTH: boolean;
  thSubjects: string[];
  notes: string;
  sourceFileId: string | null;
  createdBy: string;
  createdByName: string;
  updatedAt: string;
}

export interface UploadedFileRecord {
  id: string;
  originalName: string;
  storedName: string;
  mimeType: string;
  sizeBytes: number;
  examSession: string;
  formLevel: FormLevel | 'Mixed';
  extractedCount: number;
  uploadedBy: string;
  uploadedByName: string;
  uploadedAt: string;
}

export interface ParsedPreviewRow {
  tempId: string;
  studentName: string;
  icNumber: string;
  formLevel: FormLevel;
  className: string;
  examSession: string;
  bmRaw: string;
  sejarahRaw: string;
  notes: string;
}

export interface DashboardSummary {
  total: number;
  layak: number;
  tidakLayak1: number;
  tidakLayak2: number;
  tidakLayakTotal: number;
  thCount: number;
  thBM: number;
  thSejarah: number;
  thBoth: number;
  passRate: number;
  byClass: Array<{
    className: string;
    formLevel: FormLevel;
    total: number;
    layak: number;
    tidakLayak1: number;
    tidakLayak2: number;
    thCount: number;
    bmPass: number;
    sejarahPass: number;
    passRate: number;
  }>;
  classes: string[];
  sessions: string[];
}
