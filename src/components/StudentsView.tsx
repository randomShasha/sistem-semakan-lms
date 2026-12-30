import { useMemo, useState } from 'react';
import { ArrowUpDown, Download, Edit2, Plus, Trash2 } from 'lucide-react';
import type { AuthUser, StudentRecord } from '../shared/types.ts';
import { EligibilityBadge, SubjectResultCell } from './StatusBadge.tsx';

interface StudentsViewProps {
  students: StudentRecord[];
  currentUser: AuthUser;
  loading: boolean;
  onAddStudent: () => void;
  onEditStudent: (student: StudentRecord) => void;
  onDeleteStudent: (student: StudentRecord) => Promise<void>;
  onExportCsv: () => Promise<void>;
  onExportExcel: () => Promise<void>;
  onSeedSample: () => Promise<void>;
}

type SortKey = 'studentName' | 'className' | 'bmNumeric' | 'sejarahNumeric' | 'eligibilityCategory';

export function StudentsView({
  students,
  currentUser,
  loading,
  onAddStudent,
  onEditStudent,
  onDeleteStudent,
  onExportCsv,
  onExportExcel,
  onSeedSample,
}: StudentsViewProps) {
  const [sortKey, setSortKey] = useState<SortKey>('className');
  const [sortAsc, setSortAsc] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortAsc(!sortAsc);
    else {
      setSortKey(key);
      setSortAsc(true);
    }
  }

  const sorted = useMemo(() => {
    const copy = [...students];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'bmNumeric') {
        cmp = (a.bmNumeric ?? -1) - (b.bmNumeric ?? -1);
      } else if (sortKey === 'sejarahNumeric') {
        cmp = (a.sejarahNumeric ?? -1) - (b.sejarahNumeric ?? -1);
      } else {
        cmp = String(a[sortKey]).localeCompare(String(b[sortKey]));
      }
      return sortAsc ? cmp : -cmp;
    });
    return copy;
  }, [students, sortKey, sortAsc]);

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-[#0F172A]">
            Student Records ({sorted.length})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Filtered view honoring form, class, exam session, status, and global search
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void onExportCsv()}
            disabled={sorted.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => void onExportExcel()}
            disabled={sorted.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={onAddStudent}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#059669] rounded-lg hover:bg-[#047857] cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Student</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="p-8 space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-10 rounded-lg bg-slate-100 animate-pulse" />
          ))}
        </div>
      ) : sorted.length === 0 ? (
        <div className="p-10 text-center">
          <p className="text-sm font-medium text-[#0F172A]">No matching student records found.</p>
          <p className="mt-1 text-xs text-slate-500">
            Adjust your filters or add new student results.
          </p>
          <div className="mt-4 flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onAddStudent}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#059669] rounded-lg hover:bg-[#047857] cursor-pointer"
            >
              Add Student
            </button>
            <button
              type="button"
              onClick={() => void onSeedSample()}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
            >
              Load Sample Cohort
            </button>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-5">
                  <button
                    type="button"
                    onClick={() => toggleSort('studentName')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A] cursor-pointer whitespace-nowrap"
                  >
                    <span>Student Name</span>
                    <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-2.5 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('className')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A] cursor-pointer whitespace-nowrap"
                  >
                    <span>Form &amp; Class</span>
                    <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-2.5 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('bmNumeric')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A] cursor-pointer whitespace-nowrap"
                  >
                    <span>Bahasa Melayu</span>
                    <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-2.5 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('sejarahNumeric')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A] cursor-pointer whitespace-nowrap"
                  >
                    <span>Sejarah</span>
                    <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-2.5 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('eligibilityCategory')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A] cursor-pointer whitespace-nowrap"
                  >
                    <span>LMS Status</span>
                    <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-2.5 px-4">Notes</th>
                <th className="py-2.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {sorted.map((s) => {
                const canDelete = currentUser.role === 'admin' || s.createdBy === currentUser.id;
                return (
                  <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-5">
                      <div className="font-semibold text-[#0F172A]">{s.studentName}</div>
                      <div className="text-xs text-slate-500 font-mono tabular-nums">
                        {s.icNumber || '—'} · {s.examSession}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <div className="text-[#0F172A] font-medium">{s.className}</div>
                      <div className="text-xs text-slate-500">{s.formLevel}</div>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <SubjectResultCell raw={s.bmRaw} grade={s.bmGrade} outcome={s.bmOutcome} />
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <SubjectResultCell raw={s.sejarahRaw} grade={s.sejarahGrade} outcome={s.sejarahOutcome} />
                    </td>
                    <td className="py-2.5 px-4">
                      <EligibilityBadge category={s.eligibilityCategory} compact />
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 max-w-[180px] truncate" title={s.notes}>
                      {s.notes || '—'}
                    </td>
                    <td className="py-2.5 px-5 text-right whitespace-nowrap">
                      {confirmDeleteId === s.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              void onDeleteStudent(s);
                            }}
                            className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 rounded-md hover:bg-red-700 cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1 text-xs font-semibold text-slate-600 bg-slate-100 rounded-md hover:bg-slate-200 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onEditStudent(s)}
                            aria-label={`Edit ${s.studentName}`}
                            className="p-1.5 text-slate-600 hover:text-[#0F172A] hover:bg-slate-100 rounded-md cursor-pointer"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(s.id)}
                              aria-label={`Delete ${s.studentName}`}
                              className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
