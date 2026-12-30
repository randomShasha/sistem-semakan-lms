import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Download, Edit2, Plus, Upload } from 'lucide-react';
import type { DashboardSummary, StudentRecord } from '../shared/types.ts';
import { EligibilityBadge, SubjectResultCell } from './StatusBadge.tsx';

interface DashboardViewProps {
  summary: DashboardSummary;
  students: StudentRecord[];
  loading: boolean;
  onAddStudent: () => void;
  onOpenUpload: () => void;
  onSeedSample: () => Promise<void>;
  onEditStudent: (student: StudentRecord) => void;
  onNavigateStudents: (statusFilter?: string) => void;
  onExportExcel: () => Promise<void>;
}

const CHART_COLORS = {
  layak: '#059669',
  tidakLayak1: '#D97706',
  tidakLayak2: '#DC2626',
};

export function DashboardView({
  summary,
  students,
  loading,
  onAddStudent,
  onOpenUpload,
  onSeedSample,
  onEditStudent,
  onNavigateStudents,
  onExportExcel,
}: DashboardViewProps) {
  const donutData = [
    { name: 'LAYAK (LMS)', value: summary.layak, color: CHART_COLORS.layak },
    { name: 'Tidak Layak - 1 Subjek', value: summary.tidakLayak1, color: CHART_COLORS.tidakLayak1 },
    { name: 'Tidak Layak - 2 Subjek / TH', value: summary.tidakLayak2, color: CHART_COLORS.tidakLayak2 },
  ].filter((d) => d.value > 0);

  const interventionList = students
    .filter((s) => s.eligibilityCategory !== 'LAYAK')
    .sort((a, b) => {
      if (a.eligibilityCategory !== b.eligibilityCategory) {
        return a.eligibilityCategory === 'TIDAK_LAYAK_2' ? -1 : 1;
      }
      return a.className.localeCompare(b.className);
    })
    .slice(0, 8);

  if (!loading && summary.total === 0) {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-2xl mx-auto">
          <h2 className="font-display text-2xl font-bold text-[#0F172A]">
            No student records yet
          </h2>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-lg mx-auto">
            Upload a Form 4 or Form 5 mark sheet (PDF, Excel, or CSV) for automatic extraction,
            add an individual student manually, or load a sample Malaysian cohort to explore the dashboard.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenUpload}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#059669] rounded-lg hover:bg-[#047857] cursor-pointer whitespace-nowrap"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Upload Mark Sheet</span>
            </button>
            <button
              type="button"
              onClick={onAddStudent}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0F172A] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Student</span>
            </button>
            <button
              type="button"
              onClick={() => void onSeedSample()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer whitespace-nowrap"
            >
              <span>Load Sample Cohort (16)</span>
            </button>
          </div>
        </div>

        {/* Scoring Rule Reference Strip */}
        <div className="grid md:grid-cols-3 gap-4 max-w-4xl mx-auto">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-semibold text-emerald-700">LAYAK (LMS)</p>
            <p className="mt-1.5 text-sm text-slate-700 leading-relaxed">
              Passed both Bahasa Melayu and Sejarah (mark 40–100 or grade A+ through E).
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-semibold text-amber-800">TIDAK LAYAK - 1 Subjek</p>
            <p className="mt-1.5 text-sm text-slate-700 leading-relaxed">
              Passed 1 subject, failed (0–39 or G) or TH in the other mandatory subject.
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-semibold text-red-700">TIDAK LAYAK - 2 Subjek / TH</p>
            <p className="mt-1.5 text-sm text-slate-700 leading-relaxed">
              Failed or absent (TH) in both BM and Sejarah. TH is automatically Tidak Lulus.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Students</p>
          <p className="mt-2 font-mono text-3xl font-bold text-[#0F172A] tabular-nums">
            {summary.total}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {summary.byClass.length} classes · {summary.sessions.length} exam session{summary.sessions.length === 1 ? '' : 's'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigateStudents('LAYAK')}
          className="text-left bg-white border border-slate-200 hover:border-emerald-300 rounded-xl p-5 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-emerald-700">Layak (LMS)</p>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="font-mono text-3xl font-bold text-[#0F172A] tabular-nums">
              {summary.layak}
            </span>
            <span className="font-mono text-sm font-semibold text-emerald-700 tabular-nums">
              {summary.passRate}%
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500">Passed both BM and Sejarah</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateStudents('TIDAK_LAYAK_ALL')}
          className="text-left bg-white border border-slate-200 hover:border-amber-300 rounded-xl p-5 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-amber-800">Tidak Layak</p>
          <p className="mt-2 font-mono text-3xl font-bold text-[#0F172A] tabular-nums">
            {summary.tidakLayakTotal}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            1 Subject: {summary.tidakLayak1} · Both: {summary.tidakLayak2}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateStudents('TH_ONLY')}
          className="text-left bg-white border border-slate-200 hover:border-red-300 rounded-xl p-5 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-red-700">TH Count (Tidak Hadir)</p>
          <p className="mt-2 font-mono text-3xl font-bold text-[#0F172A] tabular-nums">
            {summary.thCount}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            BM: {summary.thBM} · Sejarah: {summary.thSejarah} · Both: {summary.thBoth}
          </p>
        </button>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h3 className="font-display text-base font-bold text-[#0F172A]">
                Eligibility by Class
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Stacked student counts across Form 4 and Form 5 classes
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onExportExcel()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export Excel</span>
            </button>
          </div>

          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={summary.byClass}
                margin={{ top: 8, right: 12, left: -16, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="className"
                  tick={{ fill: '#475569', fontSize: 12 }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#475569', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #CBD5E1',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="layak" name="LAYAK (LMS)" stackId="a" fill={CHART_COLORS.layak} radius={[0, 0, 0, 0]} />
                <Bar dataKey="tidakLayak1" name="Tidak Layak - 1 Subjek" stackId="a" fill={CHART_COLORS.tidakLayak1} />
                <Bar dataKey="tidakLayak2" name="Tidak Layak - 2 Subjek / TH" stackId="a" fill={CHART_COLORS.tidakLayak2} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-5 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#059669]" aria-hidden="true" />
              LAYAK (LMS)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#D97706]" aria-hidden="true" />
              Tidak Layak - 1 Subjek
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#DC2626]" aria-hidden="true" />
              Tidak Layak - 2 Subjek / TH
            </span>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <h3 className="font-display text-base font-bold text-[#0F172A]">
            Status Distribution
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-2">
            Share of students matching each LMS category
          </p>

          <div className="h-48 w-full min-w-0 flex-1 flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={donutData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={52}
                  outerRadius={78}
                  paddingAngle={2}
                >
                  {donutData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #CBD5E1',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-2 pt-3 border-t border-slate-100 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">LAYAK (LMS)</span>
              <span className="font-mono font-semibold text-emerald-700 tabular-nums">{summary.layak}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Tidak Layak - 1 Subjek</span>
              <span className="font-mono font-semibold text-amber-800 tabular-nums">{summary.tidakLayak1}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Tidak Layak - 2 Subjek / TH</span>
              <span className="font-mono font-semibold text-red-700 tabular-nums">{summary.tidakLayak2}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Priority Intervention Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-bold text-[#0F172A]">
              Priority Intervention List
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Students currently not meeting SPM certificate eligibility (Gagal or TH)
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateStudents('TIDAK_LAYAK_ALL')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#059669] hover:text-[#047857] cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>View All</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {interventionList.length === 0 ? (
          <div className="p-8 text-center text-sm text-emerald-700 font-medium">
            All students in the current filter are eligible for LAYAK (LMS).
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-5">Student</th>
                  <th className="py-2.5 px-4">Class</th>
                  <th className="py-2.5 px-4">Bahasa Melayu</th>
                  <th className="py-2.5 px-4">Sejarah</th>
                  <th className="py-2.5 px-4">LMS Status</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {interventionList.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-5">
                      <div className="font-semibold text-[#0F172A]">{s.studentName}</div>
                      <div className="text-xs text-slate-500 font-mono tabular-nums">
                        {s.icNumber || 'No ID'} · {s.examSession}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="text-sm text-[#0F172A]">{s.className}</div>
                      <div className="text-xs text-slate-500">{s.formLevel}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <SubjectResultCell raw={s.bmRaw} grade={s.bmGrade} outcome={s.bmOutcome} />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <SubjectResultCell raw={s.sejarahRaw} grade={s.sejarahGrade} outcome={s.sejarahOutcome} />
                    </td>
                    <td className="py-3 px-4">
                      <EligibilityBadge category={s.eligibilityCategory} compact />
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => onEditStudent(s)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                      >
                        <Edit2 className="h-3 w-3" aria-hidden="true" />
                        <span>Edit</span>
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
