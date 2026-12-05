import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  query,
} from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  ArrowLeftRight,
  BellRing,
  BookMarked,
  BookOpen,
  CheckCircle2,
  Database,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  db,
  handleFirestoreError,
  OperationType,
} from '../../lib/firebase';
import {
  fetchLibraryPolicy,
  runAutomaticReminderSweep,
  seedSampleLibraryData,
} from '../../lib/libraryService';
import {
  DEFAULT_POLICY,
  formatReadableDate,
  getLoanTimingState,
} from '../../lib/libraryUtils';
import type {
  AdminTab,
  BookRecord,
  LibraryPolicy,
  LoanRecord,
  PortalMode,
  ReminderRecord,
  StudentRecord,
} from '../../types/library';
import { AdminCharts } from './AdminCharts';
import { BookManagement } from './BookManagement';
import { CirculationPanel } from './CirculationPanel';
import { RemindersCenter } from './RemindersCenter';
import { StudentManagement } from './StudentManagement';
import { BookCover } from '../BookCover';

interface AdminPortalProps {
  onSwitchPortal: (portal: PortalMode) => void;
}

export function AdminPortal({ onSwitchPortal }: AdminPortalProps) {
  const {
    user,
    authReady,
    isAdmin,
    adminChecked,
    signingIn,
    authError,
    signInWithGoogle,
    signOut,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [issueTrigger, setIssueTrigger] = useState(false);

  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [loans, setLoans] = useState<LoanRecord[]>([]);
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [policy, setPolicy] = useState<LibraryPolicy>(DEFAULT_POLICY);

  const [loadingData, setLoadingData] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [sweeping, setSweeping] = useState(false);
  const [autoSweptOnce, setAutoSweptOnce] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);

  const notify = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    setToast({ text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  // Subscribe to live Firestore collections once authenticated as Admin
  useEffect(() => {
    if (!authReady || !adminChecked || !user || !isAdmin) {
      setLoadingData(false);
      return;
    }

    setLoadingData(true);
    let policyLoaded = false;

    fetchLibraryPolicy()
      .then((p) => {
        setPolicy(p);
        policyLoaded = true;
      })
      .catch(() => {
        policyLoaded = true;
      });

    const unsubStudents = onSnapshot(
      query(collection(db, 'students'), limit(250)),
      (snap) => {
        setStudents(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudentRecord, 'id'>) }))
        );
        if (policyLoaded) setLoadingData(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'students')
    );

    const unsubBooks = onSnapshot(
      query(collection(db, 'books'), limit(250)),
      (snap) => {
        setBooks(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BookRecord, 'id'>) }))
        );
        setLoadingData(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'books')
    );

    const unsubLoans = onSnapshot(
      query(collection(db, 'loans'), limit(250)),
      (snap) => {
        setLoans(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LoanRecord, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'loans')
    );

    const unsubReminders = onSnapshot(
      query(collection(db, 'reminders'), limit(250)),
      (snap) => {
        setReminders(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReminderRecord, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'reminders')
    );

    return () => {
      unsubStudents();
      unsubBooks();
      unsubLoans();
      unsubReminders();
    };
  }, [authReady, adminChecked, user, isAdmin]);

  // Automatic reminder sweep when enabled and loans are loaded
  useEffect(() => {
    if (!isAdmin || autoSweptOnce || loadingData || loans.length === 0 || !policy.autoSweepEnabled) {
      return;
    }
    setAutoSweptOnce(true);
    runAutomaticReminderSweep(loans, policy)
      .then(({ sentCount, markedOverdueCount }) => {
        if (sentCount > 0 || markedOverdueCount > 0) {
          notify(
            `Auto-reminder check complete: ${sentCount} reminder(s) dispatched, ${markedOverdueCount} loan(s) marked overdue.`,
            'success'
          );
        }
      })
      .catch(() => undefined);
  }, [isAdmin, autoSweptOnce, loadingData, loans, policy, notify]);

  const stats = useMemo(() => {
    const totalStudents = students.length;
    const totalAvailableBooks = books.reduce((sum, b) => sum + b.availableQuantity, 0);
    const totalIssuedBooks = books.reduce((sum, b) => sum + b.issuedQuantity, 0);

    let dueSoonCount = 0;
    let overdueCount = 0;
    for (const loan of loans) {
      const timing = getLoanTimingState(loan, policy.firstReminderDays);
      if (timing.isDueSoon) dueSoonCount += 1;
      if (timing.isOverdue) overdueCount += 1;
    }

    const recentlyIssued = [...loans]
      .filter((l) => l.status !== 'returned')
      .sort((a, b) => (b.issuedDate || '').localeCompare(a.issuedDate || ''))
      .slice(0, 5);

    const recentlyReturned = [...loans]
      .filter((l) => l.status === 'returned')
      .sort((a, b) => (b.returnedDate || '').localeCompare(a.returnedDate || ''))
      .slice(0, 5);

    return {
      totalStudents,
      totalAvailableBooks,
      totalIssuedBooks,
      dueSoonCount,
      overdueCount,
      recentlyIssued,
      recentlyReturned,
    };
  }, [students, books, loans, policy.firstReminderDays]);

  const handleRunManualSweep = async () => {
    setSweeping(true);
    try {
      const { sentCount, markedOverdueCount } = await runAutomaticReminderSweep(loans, policy);
      if (sentCount === 0 && markedOverdueCount === 0) {
        notify('All due-soon and overdue reminders are already up to date.', 'success');
      } else {
        notify(
          `Dispatched ${sentCount} automatic reminder(s) and updated ${markedOverdueCount} overdue record(s).`,
          'success'
        );
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reminder sweep failed.', 'error');
    } finally {
      setSweeping(false);
    }
  };

  const handleSeedSample = async () => {
    if (!user?.email) return;
    setSeeding(true);
    try {
      await seedSampleLibraryData(user.email);
      notify('Sample college books, student IDs, loans, and reminders loaded.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to populate sample data.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  // ---------- Secure Admin Login Gate ----------
  if (!authReady || !adminChecked) {
    return (
      <div className="min-h-screen bg-[#F8F5EE] flex items-center justify-center p-6">
        <div className="text-sm text-[#475569]">Verifying library manager credentials...</div>
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <div className="min-h-screen bg-[#F8F5EE] flex flex-col justify-between p-6">
        <div className="max-w-7xl w-full mx-auto flex items-center justify-between">
          <button
            type="button"
            onClick={() => onSwitchPortal('landing')}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#475569] hover:text-[#132238] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Smart Library
          </button>
          <button
            type="button"
            onClick={() => onSwitchPortal('student')}
            className="text-sm font-medium text-[#3D6347] hover:underline cursor-pointer"
          >
            Go to Student Portal
          </button>
        </div>

        <div className="max-w-md w-full mx-auto bg-white border border-[#E3DDD0] rounded-2xl p-8">
          <div className="w-11 h-11 rounded-xl bg-[#132238] text-white flex items-center justify-center mb-5">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-[#132238]">
            Admin / Library Manager Sign In
          </h1>
          <p className="text-sm text-[#475569] mt-2 leading-relaxed">
            Sign in with an authorized librarian Google account to manage students, book
            inventory, circulation records, and automated reminders.
          </p>

          {authError && (
            <div className="mt-4 p-3 rounded-lg bg-[#FCECEC] text-[#A62B2B] text-xs leading-relaxed">
              {authError}
            </div>
          )}

          {user && !isAdmin && (
            <div className="mt-4 p-4 rounded-lg bg-[#FBF3E4] text-[#9A5B13] text-xs space-y-2">
              <p className="font-semibold">
                Signed in as {user.email}, which does not have administrator privileges.
              </p>
              <p>
                Switch to an authorized librarian account or continue to the Student Portal.
              </p>
            </div>
          )}

          <div className="mt-6 space-y-3">
            <button
              type="button"
              disabled={signingIn}
              onClick={signInWithGoogle}
              className="w-full py-2.5 px-4 rounded-lg bg-[#132238] hover:bg-[#1E3A5F] text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
            >
              {signingIn
                ? 'Connecting Google Account...'
                : user && !isAdmin
                ? 'Sign In with Authorized Account'
                : 'Sign In with Google'}
            </button>

            {user && (
              <button
                type="button"
                onClick={signOut}
                className="w-full py-2 px-4 rounded-lg border border-[#D4CEC0] text-xs font-medium text-[#475569] hover:text-[#132238] cursor-pointer"
              >
                Sign Out ({user.email})
              </button>
            )}
          </div>
        </div>

        <div className="text-center text-xs text-[#64748B]">
          Smart Library · Role-protected Administrative Console
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'circulation', label: 'Issue & Return', icon: ArrowLeftRight },
    { id: 'books', label: 'Book Catalog', icon: BookOpen },
    { id: 'students', label: 'Students & IDs', icon: Users },
    { id: 'reminders', label: 'Auto Reminders', icon: BellRing },
    { id: 'settings', label: 'Library Settings', icon: Settings },
  ];

  const activeLabel = navItems.find((n) => n.id === activeTab)?.label || 'Dashboard';

  return (
    <div className="min-h-screen bg-[#F8F5EE] text-[#132238] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 bg-[#132238] text-white flex-col justify-between">
        <div>
          <div className="px-6 py-5 border-b border-white/10">
            <button
              type="button"
              onClick={() => onSwitchPortal('landing')}
              className="text-left cursor-pointer"
            >
              <span className="text-lg font-bold tracking-tight font-display text-white">
                Smart Library
              </span>
              <span className="block text-[11px] text-[#A7C4AE] mt-0.5">
                Library Manager Console
              </span>
            </button>
          </div>

          <nav className="p-4 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white/12 text-white'
                      : 'text-[#CBD5E1] hover:text-white hover:bg-white/6'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-white/10 space-y-3">
          <button
            type="button"
            onClick={() => onSwitchPortal('student')}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-xs font-medium text-[#D5E3D8] bg-white/6 hover:bg-white/12 transition-colors cursor-pointer"
          >
            <GraduationCap className="w-4 h-4 shrink-0" />
            <span>Preview Student Portal</span>
          </button>

          <div className="px-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-white truncate">
                {user.displayName || 'Library Manager'}
              </p>
              <p className="text-[11px] text-[#94A3B8] truncate">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={signOut}
              title="Sign Out"
              className="p-1.5 text-[#94A3B8] hover:text-white rounded-md cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#132238]/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 bg-[#132238] text-white flex flex-col justify-between z-10">
            <div>
              <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
                <span className="text-lg font-bold font-display">Smart Library</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1 text-[#CBD5E1] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="p-4 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium ${
                        activeTab === item.id ? 'bg-white/12 text-white' : 'text-[#CBD5E1]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            <div className="p-4 border-t border-white/10 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onSwitchPortal('student');
                }}
                className="w-full text-left px-3 py-2 text-xs text-[#D5E3D8] bg-white/8 rounded-lg"
              >
                Preview Student Portal
              </button>
              <button
                type="button"
                onClick={signOut}
                className="w-full text-left px-3 py-2 text-xs text-[#CBD5E1]"
              >
                Sign Out ({user.email})
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="bg-white border-b border-[#E3DDD0] px-6 py-4 flex items-center justify-between gap-4 sticky top-0 z-10">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#132238] hover:bg-[#F8F5EE] rounded-lg cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-[#64748B] truncate">
              <span>Admin Console</span>
              <span className="mx-2" aria-hidden="true">/</span>
              <span className="font-semibold text-[#132238]">{activeLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={sweeping}
              onClick={handleRunManualSweep}
              className="hidden sm:inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#132238] bg-[#F8F5EE] border border-[#D4CEC0] hover:bg-[#EAE3D5] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BellRing className="w-3.5 h-3.5 text-[#9A5B13]" />
              {sweeping ? 'Checking...' : 'Run Auto-Reminders'}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('circulation');
                setIssueTrigger(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#132238] hover:bg-[#1E3A5F] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BookMarked className="w-3.5 h-3.5" />
              Issue Book
            </button>
          </div>
        </header>

        {/* Toast Feedback */}
        {toast && (
          <div className="px-6 pt-4">
            <div
              className={`rounded-lg px-4 py-3 text-sm flex items-center justify-between gap-3 border ${
                toast.tone === 'error'
                  ? 'bg-[#FCECEC] border-[#F5C6C6] text-[#A62B2B]'
                  : 'bg-[#EAF1EC] border-[#C5DBC9] text-[#3D6347]'
              }`}
            >
              <div className="flex items-center gap-2">
                {toast.tone === 'error' ? (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                )}
                <span>{toast.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-6">
          {activeTab === 'overview' && (
            <>
              {/* Empty Library Onboarding Banner */}
              {!loadingData && books.length === 0 && students.length === 0 && (
                <div className="bg-white border border-[#E3DDD0] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-semibold text-[#132238]">
                      Welcome to your Smart Library Console
                    </h2>
                    <p className="text-sm text-[#475569] mt-1">
                      Your Firestore database is ready. Load our starter college catalog (5 books, 4
                      student IDs, active &amp; overdue loans) or start adding records directly.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={handleSeedSample}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#3D6347] hover:bg-[#315139] rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    <Database className="w-4 h-4" />
                    {seeding ? 'Populating...' : 'Populate Sample Library Data'}
                  </button>
                </div>
              )}

              {/* 5-KPI Strip */}
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
                <div className="bg-white border border-[#E3DDD0] rounded-xl p-5">
                  <p className="text-xs font-medium text-[#64748B]">Registered Students</p>
                  <p className="text-2xl font-bold text-[#132238] font-mono-num mt-2">
                    {stats.totalStudents}
                  </p>
                  <p className="text-xs text-[#3D6347] mt-1">Active ID cards</p>
                </div>

                <div className="bg-white border border-[#E3DDD0] rounded-xl p-5">
                  <p className="text-xs font-medium text-[#64748B]">Available Copies</p>
                  <p className="text-2xl font-bold text-[#3D6347] font-mono-num mt-2">
                    {stats.totalAvailableBooks}
                  </p>
                  <p className="text-xs text-[#64748B] mt-1">
                    Across {books.length} title{books.length === 1 ? '' : 's'}
                  </p>
                </div>

                <div className="bg-white border border-[#E3DDD0] rounded-xl p-5">
                  <p className="text-xs font-medium text-[#64748B]">Issued Books</p>
                  <p className="text-2xl font-bold text-[#132238] font-mono-num mt-2">
                    {stats.totalIssuedBooks}
                  </p>
                  <p className="text-xs text-[#64748B] mt-1">Currently checked out</p>
                </div>

                <div className="bg-white border border-[#E3DDD0] rounded-xl p-5">
                  <p className="text-xs font-medium text-[#64748B]">Due Soon</p>
                  <p className="text-2xl font-bold text-[#9A5B13] font-mono-num mt-2">
                    {stats.dueSoonCount}
                  </p>
                  <p className="text-xs text-[#9A5B13] mt-1">
                    Within {policy.firstReminderDays} days
                  </p>
                </div>

                <div className="bg-white border border-[#E3DDD0] rounded-xl p-5 col-span-2 md:col-span-1">
                  <p className="text-xs font-medium text-[#64748B]">Overdue Books</p>
                  <p className="text-2xl font-bold text-[#A62B2B] font-mono-num mt-2">
                    {stats.overdueCount}
                  </p>
                  <p className="text-xs text-[#A62B2B] mt-1">Past return date</p>
                </div>
              </div>

              {/* Charts */}
              <AdminCharts books={books} loans={loans} />

              {/* Recently Issued & Recently Returned */}
              <div className="grid lg:grid-cols-2 gap-6">
                <div className="bg-white border border-[#E3DDD0] rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#E3DDD0] flex items-center justify-between">
                    <h3 className="text-base font-semibold text-[#132238]">
                      Recently Issued Books
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('circulation')}
                      className="text-xs font-medium text-[#132238] hover:underline cursor-pointer"
                    >
                      View all
                    </button>
                  </div>
                  <div className="divide-y divide-[#F1ECE1]">
                    {stats.recentlyIssued.length === 0 ? (
                      <div className="py-10 px-5 text-center text-sm text-[#64748B]">
                        No active issued books.
                      </div>
                    ) : (
                      stats.recentlyIssued.map((loan) => {
                        const timing = getLoanTimingState(loan, policy.firstReminderDays);
                        return (
                          <div key={loan.id} className="px-5 py-3.5 flex items-center gap-3.5">
                            <BookCover
                              coverUrl={loan.bookCoverUrl}
                              title={loan.bookTitle}
                              author={loan.bookAuthor}
                              className="w-10 h-14"
                            />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-[#132238] truncate">
                                {loan.bookTitle}
                              </p>
                              <p className="text-xs text-[#64748B] truncate mt-0.5">
                                {loan.studentName} ·{' '}
                                <span className="font-mono-num">{loan.studentLibraryId}</span>
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <p
                                className={`text-xs font-semibold ${
                                  timing.tone === 'crimson'
                                    ? 'text-[#A62B2B]'
                                    : timing.tone === 'amber'
                                    ? 'text-[#9A5B13]'
                                    : 'text-[#132238]'
                                }`}
                              >
                                {timing.label}
                              </p>
                              <p className="text-[11px] font-mono-num text-[#64748B] mt-0.5">
                                Due {formatReadableDate(loan.dueDate)}
                              </p>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="bg-white border border-[#E3DDD0] rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#E3DDD0] flex items-center justify-between">
                    <h3 className="text-base font-semibold text-[#132238]">
                      Recently Returned Books
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('circulation')}
                      className="text-xs font-medium text-[#132238] hover:underline cursor-pointer"
                    >
                      Circulation log
                    </button>
                  </div>
                  <div className="divide-y divide-[#F1ECE1]">
                    {stats.recentlyReturned.length === 0 ? (
                      <div className="py-10 px-5 text-center text-sm text-[#64748B]">
                        No returned books recorded yet.
                      </div>
                    ) : (
                      stats.recentlyReturned.map((loan) => (
                        <div key={loan.id} className="px-5 py-3.5 flex items-center gap-3.5">
                          <BookCover
                            coverUrl={loan.bookCoverUrl}
                            title={loan.bookTitle}
                            author={loan.bookAuthor}
                            className="w-10 h-14"
                          />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-[#132238] truncate">
                              {loan.bookTitle}
                            </p>
                            <p className="text-xs text-[#64748B] truncate mt-0.5">
                              {loan.studentName} ·{' '}
                              <span className="font-mono-num">{loan.studentLibraryId}</span>
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-xs font-semibold text-[#3D6347]">Returned</p>
                            <p className="text-[11px] font-mono-num text-[#64748B] mt-0.5">
                              {formatReadableDate(loan.returnedDate)}
                            </p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </>
          )}

          {activeTab === 'students' && (
            <StudentManagement students={students} loans={loans} onNotify={notify} />
          )}

          {activeTab === 'books' && <BookManagement books={books} onNotify={notify} />}

          {activeTab === 'circulation' && (
            <CirculationPanel
              books={books}
              students={students}
              loans={loans}
              policy={policy}
              initialIssueOpen={issueTrigger}
              onCloseInitialIssue={() => setIssueTrigger(false)}
              onNotify={notify}
            />
          )}

          {activeTab === 'reminders' && (
            <RemindersCenter
              loans={loans}
              reminders={reminders}
              policy={policy}
              sweeping={sweeping}
              onRunSweep={handleRunManualSweep}
              onPolicySaved={setPolicy}
              onNotify={notify}
            />
          )}

          {activeTab === 'settings' && (
            <div className="grid lg:grid-cols-2 gap-6">
              <div className="bg-white border border-[#E3DDD0] rounded-xl p-6 space-y-4">
                <h3 className="text-base font-semibold text-[#132238]">
                  Sample College Collection
                </h3>
                <p className="text-sm text-[#475569] leading-relaxed">
                  Load or refresh starter demonstration records (5 academic books with covers, 4
                  student library IDs, active/due-soon/overdue loans, and initial reminder logs) to
                  explore every workflow.
                </p>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleSeedSample}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#3D6347] hover:bg-[#315139] rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  <Database className="w-4 h-4" />
                  {seeding ? 'Populating...' : 'Populate Sample Library Data'}
                </button>
              </div>

              <div className="bg-white border border-[#E3DDD0] rounded-xl p-6 space-y-3">
                <h3 className="text-base font-semibold text-[#132238]">
                  Administrator Access &amp; Security
                </h3>
                <p className="text-sm text-[#475569] leading-relaxed">
                  Signed in as <span className="font-semibold text-[#132238]">{user.email}</span>.
                  Student PII, circulation records, and inventory writes are protected by Firestore
                  role-based security rules.
                </p>
                <div className="pt-2 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => onSwitchPortal('student')}
                    className="px-4 py-2 text-xs font-medium text-[#132238] bg-[#F8F5EE] border border-[#D4CEC0] rounded-lg hover:bg-[#EAE3D5] cursor-pointer"
                  >
                    Open Student Portal Preview
                  </button>
                  <button
                    type="button"
                    onClick={signOut}
                    className="px-4 py-2 text-xs font-medium text-[#A62B2B] bg-[#FCECEC] rounded-lg hover:bg-[#F8D8D8] cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
