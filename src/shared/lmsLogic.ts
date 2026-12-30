export type UserRole = 'admin' | 'teacher';

export type FormLevel = 'Tingkatan 4' | 'Tingkatan 5';

export type SubjectOutcome = 'Lulus' | 'Gagal' | 'TH' | 'Invalid';

export type EligibilityCategory = 'LAYAK' | 'TIDAK_LAYAK_1' | 'TIDAK_LAYAK_2';

export interface SubjectEvaluation {
  raw: string;
  numeric: number | null;
  grade: string;
  outcome: SubjectOutcome;
  isPass: boolean;
}

export interface EligibilityEvaluation {
  category: EligibilityCategory;
  label: string;
  shortLabel: string;
  failedSubjects: string[];
  thSubjects: string[];
  hasTH: boolean;
}

export const PASS_GRADES = ['A+', 'A', 'A-', 'B+', 'B', 'C+', 'C', 'D', 'E'] as const;
export const ALL_GRADES = [...PASS_GRADES, 'G', 'TH'] as const;

export function numericToSpmGrade(mark: number): string {
  if (mark >= 90) return 'A+';
  if (mark >= 80) return 'A';
  if (mark >= 70) return 'A-';
  if (mark >= 65) return 'B+';
  if (mark >= 60) return 'B';
  if (mark >= 55) return 'C+';
  if (mark >= 50) return 'C';
  if (mark >= 45) return 'D';
  if (mark >= 40) return 'E';
  return 'G';
}

export function evaluateSubject(input: string | number | null | undefined): SubjectEvaluation {
  if (input === null || input === undefined) {
    return { raw: 'TH', numeric: null, grade: 'TH', outcome: 'TH', isPass: false };
  }

  const trimmed = String(input).trim().toUpperCase();
  if (!trimmed || trimmed === 'TH' || trimmed === 'TIDAK HADIR' || trimmed === 'ABS' || trimmed === 'ABSENT' || trimmed === '-') {
    return { raw: 'TH', numeric: null, grade: 'TH', outcome: 'TH', isPass: false };
  }

  // Handle combined formats like "78 (A-)" or "78 A-" or "G (25)"
  const numericMatch = trimmed.match(/^(\d{1,3}(?:\.\d+)?)$/);
  if (numericMatch) {
    const val = Number(numericMatch[1]);
    if (Number.isFinite(val) && val >= 0 && val <= 100) {
      const rounded = Math.round(val);
      const grade = numericToSpmGrade(rounded);
      const isPass = rounded >= 40;
      return {
        raw: String(rounded),
        numeric: rounded,
        grade,
        outcome: isPass ? 'Lulus' : 'Gagal',
        isPass,
      };
    }
    return { raw: trimmed, numeric: null, grade: '?', outcome: 'Invalid', isPass: false };
  }

  // Check exact SPM grade letter
  if (trimmed === 'G') {
    return { raw: 'G', numeric: null, grade: 'G', outcome: 'Gagal', isPass: false };
  }

  if ((PASS_GRADES as readonly string[]).includes(trimmed)) {
    return { raw: trimmed, numeric: null, grade: trimmed, outcome: 'Lulus', isPass: true };
  }

  // Fallback extraction for "65/100" or "65%" or "72 B+"
  const embeddedNum = trimmed.match(/^(\d{1,3}(?:\.\d+)?)\s*(?:%|\/\s*100|\([A-G][+-]?\)|[A-G][+-]?)$/);
  if (embeddedNum) {
    const val = Number(embeddedNum[1]);
    if (Number.isFinite(val) && val >= 0 && val <= 100) {
      const rounded = Math.round(val);
      const grade = numericToSpmGrade(rounded);
      const isPass = rounded >= 40;
      return {
        raw: String(rounded),
        numeric: rounded,
        grade,
        outcome: isPass ? 'Lulus' : 'Gagal',
        isPass,
      };
    }
  }

  return { raw: trimmed, numeric: null, grade: '?', outcome: 'Invalid', isPass: false };
}

export function evaluateEligibility(
  bmInput: string | number | null | undefined,
  sejarahInput: string | number | null | undefined
): EligibilityEvaluation & { bm: SubjectEvaluation; sejarah: SubjectEvaluation } {
  const bm = evaluateSubject(bmInput);
  const sejarah = evaluateSubject(sejarahInput);

  const failedSubjects: string[] = [];
  const thSubjects: string[] = [];

  if (!bm.isPass) {
    failedSubjects.push('Bahasa Melayu');
    if (bm.outcome === 'TH') thSubjects.push('Bahasa Melayu');
  }
  if (!sejarah.isPass) {
    failedSubjects.push('Sejarah');
    if (sejarah.outcome === 'TH') thSubjects.push('Sejarah');
  }

  const hasTH = thSubjects.length > 0;

  if (bm.isPass && sejarah.isPass) {
    return {
      bm,
      sejarah,
      category: 'LAYAK',
      label: 'LAYAK (LMS)',
      shortLabel: 'LAYAK (LMS)',
      failedSubjects,
      thSubjects,
      hasTH: false,
    };
  }

  if (failedSubjects.length === 1) {
    return {
      bm,
      sejarah,
      category: 'TIDAK_LAYAK_1',
      label: 'TIDAK LAYAK - Gagal/TH Satu Subjek',
      shortLabel: 'TIDAK LAYAK - 1 Subjek',
      failedSubjects,
      thSubjects,
      hasTH,
    };
  }

  return {
    bm,
    sejarah,
    category: 'TIDAK_LAYAK_2',
    label: 'TIDAK LAYAK - Gagal/TH Kedua-dua',
    shortLabel: 'TIDAK LAYAK - 2 Subjek / TH',
    failedSubjects,
    thSubjects,
    hasTH,
  };
}

export function normalizeFormLevel(input: string | null | undefined, className?: string): FormLevel {
  const raw = String(input || '').toLowerCase();
  if (raw.includes('5') || raw.includes('lima') || raw.includes('five')) return 'Tingkatan 5';
  if (raw.includes('4') || raw.includes('empat') || raw.includes('four')) return 'Tingkatan 4';
  const cls = String(className || '').trim();
  if (/^5\b|^5[a-z]/i.test(cls)) return 'Tingkatan 5';
  return 'Tingkatan 4';
}
