import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import type { EligibilityCategory, SubjectOutcome } from '../shared/lmsLogic.ts';

export function EligibilityBadge({
  category,
  compact = false,
}: {
  category: EligibilityCategory;
  compact?: boolean;
}) {
  if (category === 'LAYAK') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>LAYAK (LMS)</span>
      </span>
    );
  }

  if (category === 'TIDAK_LAYAK_1') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 whitespace-nowrap shrink-0">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{compact ? 'TIDAK LAYAK - 1 Subjek' : 'TIDAK LAYAK - Gagal/TH Satu Subjek'}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 whitespace-nowrap shrink-0">
      <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{compact ? 'TIDAK LAYAK - 2 Subjek / TH' : 'TIDAK LAYAK - Gagal/TH Kedua-dua'}</span>
    </span>
  );
}

export function SubjectResultCell({
  raw,
  grade,
  outcome,
}: {
  raw: string;
  grade: string;
  outcome: SubjectOutcome;
}) {
  const toneClass =
    outcome === 'Lulus'
      ? 'text-emerald-700'
      : outcome === 'TH'
      ? 'text-red-700 font-semibold'
      : 'text-amber-700 font-semibold';

  const displayRaw = raw === grade ? grade : `${raw} (${grade})`;

  return (
    <div className="flex flex-col leading-tight">
      <span className="font-mono text-xs font-medium text-[#0F172A] tabular-nums">
        {displayRaw}
      </span>
      <span className={`text-[11px] ${toneClass}`}>
        {outcome === 'TH' ? 'TH · Tidak Lulus' : outcome}
      </span>
    </div>
  );
}
