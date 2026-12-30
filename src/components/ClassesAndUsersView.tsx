import { ArrowRight, Shield } from 'lucide-react';
import type { AuthUser, DashboardSummary } from '../shared/types.ts';
import type { UserRole } from '../shared/lmsLogic.ts';

interface ClassesViewProps {
  summary: DashboardSummary;
  onSelectClass: (className: string, formLevel: string) => void;
}

export function ClassesView({ summary, onSelectClass }: ClassesViewProps) {
  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-bold text-[#0F172A]">
            Class Performance &amp; Eligibility Breakdown
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Compare Bahasa Melayu and Sejarah pass counts alongside TH attendance by class
          </p>
        </div>

        {summary.byClass.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No classes available yet. Add student records or upload a mark sheet to populate classes.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-5">Class</th>
                  <th className="py-2.5 px-4">Form</th>
                  <th className="py-2.5 px-4 text-right">Total</th>
                  <th className="py-2.5 px-4 text-right">BM Pass</th>
                  <th className="py-2.5 px-4 text-right">Sejarah Pass</th>
                  <th className="py-2.5 px-4 text-right">Layak (LMS)</th>
                  <th className="py-2.5 px-4 text-right">TH</th>
                  <th className="py-2.5 px-4 text-right">LMS Rate</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {summary.byClass.map((c) => (
                  <tr key={`${c.formLevel}-${c.className}`} className="hover:bg-slate-50/80">
                    <td className="py-3 px-5 font-semibold text-[#0F172A]">{c.className}</td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{c.formLevel}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0F172A]">{c.total}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">{c.bmPass}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">{c.sejarahPass}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {c.layak}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700">
                      {c.thCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#0F172A]">
                      {c.passRate}%
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectClass(c.className, c.formLevel)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#059669] hover:text-[#047857] cursor-pointer whitespace-nowrap"
                      >
                        <span>Inspect</span>
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

interface UsersViewProps {
  users: AuthUser[];
  currentUser: AuthUser;
  onUpdateRole: (id: string, role: UserRole) => Promise<void>;
}

export function UsersView({ users, currentUser, onUpdateRole }: UsersViewProps) {
  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              Staff Accounts &amp; Role Assignment
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Assign Admin or Teacher permissions across registered staff members
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
            <Shield className="h-3.5 w-3.5 text-[#059669]" aria-hidden="true" />
            <span>{users.length} accounts</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-5">Name</th>
                <th className="py-2.5 px-4">Email</th>
                <th className="py-2.5 px-4">Role</th>
                <th className="py-2.5 px-5 text-right">Change Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/80">
                  <td className="py-3 px-5 font-semibold text-[#0F172A]">
                    {u.name}
                    {u.id === currentUser.id && (
                      <span className="ml-2 text-xs font-normal text-slate-500">(You)</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-slate-600 font-mono text-xs">{u.email}</td>
                  <td className="py-3 px-4 capitalize text-xs font-semibold text-[#0F172A]">
                    {u.role}
                  </td>
                  <td className="py-3 px-5 text-right">
                    <select
                      aria-label={`Role for ${u.name}`}
                      value={u.role}
                      onChange={(e) => void onUpdateRole(u.id, e.target.value as UserRole)}
                      className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-[#0F172A]"
                    >
                      <option value="teacher">Teacher</option>
                      <option value="admin">Admin</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Scoring Rules Reference */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h3 className="font-display text-sm font-bold text-[#0F172A]">
          SPM LMS Scoring &amp; TH Cross-Check Criteria
        </h3>
        <div className="mt-3 grid md:grid-cols-3 gap-4 text-xs text-slate-700">
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5">
            <p className="font-semibold text-[#0F172A]">Lulus (Pass)</p>
            <p className="mt-1">Numeric 40–100 or Grades A+, A, A-, B+, B, C+, C, D, E.</p>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5">
            <p className="font-semibold text-[#0F172A]">Gagal (Fail)</p>
            <p className="mt-1">Numeric 0–39 or Grade G. Counted as Tidak Lulus for LMS.</p>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5">
            <p className="font-semibold text-[#0F172A]">TH (Tidak Hadir)</p>
            <p className="mt-1">Automatically classified as Tidak Lulus and tracked in TH KPI metrics.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
