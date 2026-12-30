import { useCallback, useEffect, useState } from 'react';
import {
  BookOpenCheck,
  FileUp,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { api, setAuthToken, type FilterParams } from './lib/api.ts';
import {
  computeDashboardSummary,
  filterStudentRecords,
  supabaseDb,
} from './lib/supabaseDb.ts';
import { supabase } from './supabaseClient.js';
import type { FormLevel, UserRole } from './shared/lmsLogic.ts';
import type {
  AuthUser,
  DashboardSummary,
  StudentRecord,
  UploadedFileRecord,
} from './shared/types.ts';
import { AuthView } from './components/AuthView.tsx';
import { ClassesView, UsersView } from './components/ClassesAndUsersView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { StudentModal } from './components/StudentModal.tsx';
import { StudentsView } from './components/StudentsView.tsx';
import { UploadView } from './components/UploadView.tsx';

type NavTab = 'dashboard' | 'students' | 'upload' | 'classes' | 'users';

const EMPTY_SUMMARY: DashboardSummary = {
  total: 0,
  layak: 0,
  tidakLayak1: 0,
  tidakLayak2: 0,
  tidakLayakTotal: 0,
  thCount: 0,
  thBM: 0,
  thSejarah: 0,
  thBoth: 0,
  passRate: 0,
  byClass: [],
  classes: [],
  sessions: [],
};

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [filters, setFilters] = useState<FilterParams>({
    form: 'all',
    className: 'all',
    session: 'all',
    status: 'all',
    search: '',
  });

  const [summary, setSummary] = useState<DashboardSummary>(EMPTY_SUMMARY);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [files, setFiles] = useState<UploadedFileRecord[]>([]);
  const [staffUsers, setStaffUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [bannerError, setBannerError] = useState('');
  const [bannerNotice, setBannerNotice] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentRecord | null>(null);

  const fetchAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setBannerError('');
    try {
      const [allStudents, uploadedFiles] = await Promise.all([
        supabaseDb.fetchAllStudents(user.name),
        supabaseDb.listUploadedFiles(user.name),
      ]);
      const filtered = filterStudentRecords(allStudents, filters);
      setSummary(computeDashboardSummary(allStudents, filtered));
      setStudents(filtered);
      setFiles(uploadedFiles);
      if (user.role === 'admin') {
        const uRes = await api.listUsers();
        setStaffUsers(uRes.users);
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to load records from Supabase.');
    } finally {
      setLoading(false);
    }
  }, [user, filters]);

  const syncSessionUser = useCallback(
    async (
      session: {
        access_token: string;
        user: {
          id: string;
          email?: string;
          created_at?: string;
          user_metadata?: Record<string, unknown>;
        };
      } | null
    ) => {
      if (!session?.access_token || !session.user) {
        setAuthToken(null);
        setUser(null);
        setStudents([]);
        setFiles([]);
        setStaffUsers([]);
        setSummary(EMPTY_SUMMARY);
        return;
      }

      setAuthToken(session.access_token);
      setBannerError('');

      const meta = session.user.user_metadata || {};
      const email = session.user.email || '';
      const displayName =
        (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
        (typeof meta.name === 'string' && meta.name.trim()) ||
        email.split('@')[0] ||
        'Staff Member';

      // Immediately hydrate authenticated session user from Supabase
      const fallbackUser: AuthUser = {
        id: session.user.id,
        name: displayName,
        email,
        role: 'teacher',
        createdAt: session.user.created_at || new Date().toISOString(),
      };
      setUser((prev) => (prev?.id === fallbackUser.id ? prev : fallbackUser));

      // Sync role assignment from server store without kicking out verified Supabase sessions
      try {
        const meRes = await api.me();
        setUser(meRes.user);
      } catch {
        // Keep authenticated Supabase session active with default teacher role
      }
    },
    []
  );

  useEffect(() => {
    let active = true;

    async function checkActiveSession() {
      try {
        const { data } = await supabase.auth.getSession();
        if (!active) return;
        await syncSessionUser(data.session ?? null);
      } catch (err) {
        if (active) {
          setBannerError(err instanceof Error ? err.message : 'Unable to check active session.');
        }
      } finally {
        if (active) setAuthChecked(true);
      }
    }

    void checkActiveSession();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      void syncSessionUser(session ?? null);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [syncSessionUser]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  function showNotice(msg: string) {
    setBannerNotice(msg);
    setTimeout(() => {
      setBannerNotice((cur) => (cur === msg ? '' : cur));
    }, 4000);
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    setAuthToken(null);
    setUser(null);
    setStudents([]);
    setFiles([]);
    setStaffUsers([]);
    setSummary(EMPTY_SUMMARY);
    setActiveTab('dashboard');
  }

  async function handleSaveStudent(payload: {
    id?: string;
    studentName: string;
    icNumber: string;
    formLevel: FormLevel;
    className: string;
    examSession: string;
    bmRaw: string;
    sejarahRaw: string;
    notes: string;
  }) {
    if (payload.id) {
      await supabaseDb.updateStudent(payload.id, payload);
      showNotice(`Updated record for ${payload.studentName}.`);
    } else {
      await supabaseDb.createStudent(payload);
      showNotice(`Added record for ${payload.studentName}.`);
    }
    await fetchAll();
  }

  async function handleDeleteStudent(student: StudentRecord) {
    try {
      await supabaseDb.deleteStudent(student.id);
      showNotice(`Removed record for ${student.studentName}.`);
      await fetchAll();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to delete record.');
    }
  }

  async function handleSeedSample() {
    try {
      const savedCount = await supabaseDb.seedSampleCohort();
      showNotice(`Loaded ${savedCount} sample Form 4 and Form 5 students.`);
      await fetchAll();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to load sample data.');
    }
  }

  async function handleUpdateRole(id: string, role: UserRole) {
    try {
      await api.updateUserRole(id, role);
      showNotice('Staff role updated.');
      await fetchAll();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to update role.');
    }
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="h-8 w-8 rounded-lg bg-[#059669] mx-auto animate-pulse" />
          <p className="text-sm font-medium text-slate-600">Checking session...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthView
        externalError={bannerError}
        onAuthenticated={async () => {
          const { data } = await supabase.auth.getSession();
          await syncSessionUser(data.session ?? null);
        }}
      />
    );
  }

  const navItems: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard; adminOnly?: boolean }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'students', label: 'Student Records', icon: Users },
    { id: 'upload', label: 'Smart Upload', icon: FileUp },
    { id: 'classes', label: 'Classes', icon: GraduationCap },
    { id: 'users', label: 'Role Access', icon: ShieldCheck, adminOnly: true },
  ];

  const visibleNav = navItems.filter((item) => !item.adminOnly || user.role === 'admin');
  const activeLabel = navItems.find((i) => i.id === activeTab)?.label || 'Dashboard';

  const showFilterBar = activeTab === 'dashboard' || activeTab === 'students';

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#0F172A]/60 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Deep Navy Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-[#0F172A] text-white flex flex-col shrink-0 transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
          <button
            type="button"
            onClick={() => {
              setActiveTab('dashboard');
              setMobileMenuOpen(false);
            }}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <span className="h-8 w-8 rounded-lg bg-[#059669] flex items-center justify-center shrink-0">
              <BookOpenCheck className="h-4 w-4 text-white" aria-hidden="true" />
            </span>
            <span className="font-display text-sm font-bold tracking-tight whitespace-nowrap">
              Sistem Semakan LMS
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
            className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#059669] text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="px-2">
            <p className="text-sm font-semibold text-white truncate">{user.name}</p>
            <p className="text-xs text-slate-400 truncate">
              {user.role === 'admin' ? 'Admin' : 'Teacher'} · {user.email}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-slate-200 bg-white/10 hover:bg-white/15 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="font-display text-lg font-bold text-[#0F172A] truncate whitespace-nowrap">
              {activeLabel}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {showFilterBar && (
              <div className="relative hidden md:block w-64">
                <Search
                  className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={filters.search || ''}
                  onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
                  placeholder="Search name, IC, class..."
                  className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 pl-9 pr-3 text-xs text-[#0F172A] placeholder:text-slate-400 focus:bg-white focus:border-[#059669] focus:outline-none"
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingStudent(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Student</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1400px] w-full mx-auto space-y-5">
          {bannerError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between gap-4">
              <span>{bannerError}</span>
              <button
                type="button"
                onClick={() => setBannerError('')}
                className="text-xs font-semibold hover:underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {bannerNotice && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center justify-between gap-4">
              <span>{bannerNotice}</span>
              <button
                type="button"
                onClick={() => setBannerNotice('')}
                className="text-xs font-semibold hover:underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Multi-Level Filter Bar */}
          {showFilterBar && summary.total > 0 || (showFilterBar && (filters.form !== 'all' || filters.className !== 'all' || filters.status !== 'all' || filters.session !== 'all' || filters.search)) ? (
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center gap-3">
              <div className="relative md:hidden w-full">
                <Search
                  className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={filters.search || ''}
                  onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
                  placeholder="Search name, IC, class..."
                  className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 pl-9 pr-3 text-xs text-[#0F172A]"
                />
              </div>

              <select
                aria-label="Filter by Form"
                value={filters.form || 'all'}
                onChange={(e) => setFilters((f) => ({ ...f, form: e.target.value }))}
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-[#0F172A]"
              >
                <option value="all">All Forms</option>
                <option value="Tingkatan 4">Tingkatan 4</option>
                <option value="Tingkatan 5">Tingkatan 5</option>
              </select>

              <select
                aria-label="Filter by Class"
                value={filters.className || 'all'}
                onChange={(e) => setFilters((f) => ({ ...f, className: e.target.value }))}
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-[#0F172A]"
              >
                <option value="all">All Classes</option>
                {summary.classes.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by Exam Session"
                value={filters.session || 'all'}
                onChange={(e) => setFilters((f) => ({ ...f, session: e.target.value }))}
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-[#0F172A]"
              >
                <option value="all">All Exam Sessions</option>
                {summary.sessions.map((ses) => (
                  <option key={ses} value={ses}>
                    {ses}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by Eligibility Status"
                value={filters.status || 'all'}
                onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-[#0F172A]"
              >
                <option value="all">All Eligibility Statuses</option>
                <option value="LAYAK">LAYAK (LMS)</option>
                <option value="TIDAK_LAYAK_ALL">All Tidak Layak</option>
                <option value="TIDAK_LAYAK_1">Tidak Layak - 1 Subjek</option>
                <option value="TIDAK_LAYAK_2">Tidak Layak - 2 Subjek / TH</option>
                <option value="TH_ONLY">TH (Tidak Hadir) Only</option>
              </select>

              {(filters.form !== 'all' ||
                filters.className !== 'all' ||
                filters.session !== 'all' ||
                filters.status !== 'all' ||
                Boolean(filters.search)) && (
                <button
                  type="button"
                  onClick={() =>
                    setFilters({
                      form: 'all',
                      className: 'all',
                      session: 'all',
                      status: 'all',
                      search: '',
                    })
                  }
                  className="ml-auto text-xs font-semibold text-slate-600 hover:text-[#0F172A] cursor-pointer whitespace-nowrap"
                >
                  Reset Filters
                </button>
              )}
            </div>
          ) : null}

          {/* Active Workspace View */}
          {activeTab === 'dashboard' && (
            <DashboardView
              summary={summary}
              students={students}
              loading={loading}
              onAddStudent={() => {
                setEditingStudent(null);
                setModalOpen(true);
              }}
              onOpenUpload={() => setActiveTab('upload')}
              onSeedSample={handleSeedSample}
              onEditStudent={(s) => {
                setEditingStudent(s);
                setModalOpen(true);
              }}
              onNavigateStudents={(statusFilter) => {
                setFilters((f) => ({ ...f, status: statusFilter || 'all' }));
                setActiveTab('students');
              }}
              onExportExcel={async () => supabaseDb.exportExcel(students)}
            />
          )}

          {activeTab === 'students' && (
            <StudentsView
              students={students}
              currentUser={user}
              loading={loading}
              onAddStudent={() => {
                setEditingStudent(null);
                setModalOpen(true);
              }}
              onEditStudent={(s) => {
                setEditingStudent(s);
                setModalOpen(true);
              }}
              onDeleteStudent={handleDeleteStudent}
              onExportCsv={async () => supabaseDb.exportCsv(students)}
              onExportExcel={async () => supabaseDb.exportExcel(students)}
              onSeedSample={handleSeedSample}
            />
          )}

          {activeTab === 'upload' && (
            <UploadView
              currentUser={user}
              files={files}
              onRefresh={fetchAll}
              onSavedBatch={(count) => {
                showNotice(`Saved ${count} extracted student records.`);
                setActiveTab('students');
              }}
            />
          )}

          {activeTab === 'classes' && (
            <ClassesView
              summary={summary}
              onSelectClass={(className, formLevel) => {
                setFilters((f) => ({
                  ...f,
                  className,
                  form: formLevel,
                  status: 'all',
                }));
                setActiveTab('students');
              }}
            />
          )}

          {activeTab === 'users' && user.role === 'admin' && (
            <UsersView
              users={staffUsers}
              currentUser={user}
              onUpdateRole={handleUpdateRole}
            />
          )}
        </main>
      </div>

      <StudentModal
        open={modalOpen}
        editing={editingStudent}
        existingClasses={summary.classes}
        existingSessions={summary.sessions}
        onClose={() => {
          setModalOpen(false);
          setEditingStudent(null);
        }}
        onSave={handleSaveStudent}
      />
    </div>
  );
}
