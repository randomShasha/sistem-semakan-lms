import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { ALL_GRADES, evaluateEligibility, type FormLevel } from '../shared/lmsLogic.ts';
import type { StudentRecord } from '../shared/types.ts';
import { EligibilityBadge } from './StatusBadge.tsx';

interface StudentModalProps {
  open: boolean;
  editing: StudentRecord | null;
  existingClasses: string[];
  existingSessions: string[];
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    studentName: string;
    icNumber: string;
    formLevel: FormLevel;
    className: string;
    examSession: string;
    bmRaw: string;
    sejarahRaw: string;
    notes: string;
  }) => Promise<void>;
}

export function StudentModal({
  open,
  editing,
  existingClasses,
  existingSessions,
  onClose,
  onSave,
}: StudentModalProps) {
  const [studentName, setStudentName] = useState('');
  const [icNumber, setIcNumber] = useState('');
  const [formLevel, setFormLevel] = useState<FormLevel>('Tingkatan 5');
  const [className, setClassName] = useState('5 Amanah');
  const [examSession, setExamSession] = useState('Percubaan SPM 2026');
  const [bmRaw, setBmRaw] = useState('70');
  const [sejarahRaw, setSejarahRaw] = useState('65');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (editing) {
      setStudentName(editing.studentName);
      setIcNumber(editing.icNumber);
      setFormLevel(editing.formLevel);
      setClassName(editing.className);
      setExamSession(editing.examSession);
      setBmRaw(editing.bmRaw);
      setSejarahRaw(editing.sejarahRaw);
      setNotes(editing.notes);
    } else {
      setStudentName('');
      setIcNumber('');
      setFormLevel('Tingkatan 5');
      setClassName(existingClasses[0] || '5 Amanah');
      setExamSession(existingSessions[0] || 'Percubaan SPM 2026');
      setBmRaw('');
      setSejarahRaw('');
      setNotes('');
    }
  }, [open, editing, existingClasses, existingSessions]);

  const preview = useMemo(
    () => evaluateEligibility(bmRaw || 'TH', sejarahRaw || 'TH'),
    [bmRaw, sejarahRaw]
  );

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!studentName.trim() || !className.trim()) {
      setError('Student name and class name are required.');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        id: editing?.id,
        studentName: studentName.trim(),
        icNumber: icNumber.trim(),
        formLevel,
        className: className.trim(),
        examSession: examSession.trim() || 'PPT 2026',
        bmRaw: (bmRaw.trim() || 'TH').toUpperCase(),
        sejarahRaw: (sejarahRaw.trim() || 'TH').toUpperCase(),
        notes: notes.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save record.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-modal-title"
    >
      <div className="w-full max-w-xl bg-white rounded-xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 id="student-modal-title" className="font-display text-lg font-bold text-[#0F172A]">
            {editing ? 'Edit Student Record' : 'Add Student Record'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#0F172A] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="st-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Student Full Name
              </label>
              <input
                id="st-name"
                type="text"
                required
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="e.g. Muhammad Irfan bin Zulkifli"
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-[#0F172A]"
              />
            </div>

            <div>
              <label htmlFor="st-ic" className="block text-xs font-semibold text-slate-700 mb-1.5">
                IC Number / Student ID
              </label>
              <input
                id="st-ic"
                type="text"
                value={icNumber}
                onChange={(e) => setIcNumber(e.target.value)}
                placeholder="090412-10-1231"
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm font-mono text-[#0F172A]"
              />
            </div>

            <div>
              <label htmlFor="st-form" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Form Level
              </label>
              <select
                id="st-form"
                value={formLevel}
                onChange={(e) => setFormLevel(e.target.value as FormLevel)}
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-[#0F172A] bg-white"
              >
                <option value="Tingkatan 4">Tingkatan 4</option>
                <option value="Tingkatan 5">Tingkatan 5</option>
              </select>
            </div>

            <div>
              <label htmlFor="st-class" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Class Name
              </label>
              <input
                id="st-class"
                type="text"
                required
                list="class-suggestions"
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder="e.g. 5 Amanah"
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-[#0F172A]"
              />
              <datalist id="class-suggestions">
                {existingClasses.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="st-session" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Exam Session
              </label>
              <input
                id="st-session"
                type="text"
                list="session-suggestions"
                value={examSession}
                onChange={(e) => setExamSession(e.target.value)}
                placeholder="e.g. Percubaan SPM 2026"
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-[#0F172A]"
              />
              <datalist id="session-suggestions">
                {existingSessions.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="st-bm" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Bahasa Melayu (0-100, Grade, or TH)
              </label>
              <input
                id="st-bm"
                type="text"
                list="grade-options"
                value={bmRaw}
                onChange={(e) => setBmRaw(e.target.value)}
                placeholder="e.g. 74, A-, G, or TH"
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm font-mono text-[#0F172A]"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Evaluated: {preview.bm.grade} · {preview.bm.outcome}
              </p>
            </div>

            <div>
              <label htmlFor="st-sej" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Sejarah (0-100, Grade, or TH)
              </label>
              <input
                id="st-sej"
                type="text"
                list="grade-options"
                value={sejarahRaw}
                onChange={(e) => setSejarahRaw(e.target.value)}
                placeholder="e.g. 62, C+, G, or TH"
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm font-mono text-[#0F172A]"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Evaluated: {preview.sejarah.grade} · {preview.sejarah.outcome}
              </p>
            </div>

            <datalist id="grade-options">
              {ALL_GRADES.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>

            <div className="sm:col-span-2">
              <label htmlFor="st-notes" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Notes / Intervention Remark
              </label>
              <input
                id="st-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional follow-up or medical absence note"
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-[#0F172A]"
              />
            </div>
          </div>

          {/* Live Cross-Check Preview */}
          <div className="rounded-lg bg-slate-50 border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-slate-600">Live LMS Cross-Check</p>
              <p className="text-xs text-slate-500 mt-0.5">
                {preview.hasTH
                  ? `TH detected in: ${preview.thSubjects.join(', ')}`
                  : preview.category === 'LAYAK'
                  ? 'Passed both Bahasa Melayu and Sejarah.'
                  : `Needs attention: ${preview.failedSubjects.join(', ')}`}
              </p>
            </div>
            <EligibilityBadge category={preview.category} compact />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold text-white bg-[#059669] rounded-lg hover:bg-[#047857] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : editing ? 'Update Record' : 'Save Student'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
