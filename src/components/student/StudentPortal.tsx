import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  getDocs,
  limit,
  query,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  BookOpen,
  CheckCircle2,
  Clock,
  GraduationCap,
  History,
  LogOut,
  Menu,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  db,
  handleFirestoreError,
  OperationType,
} from '../../lib/firebase';
import {
  acknowledgeReminder,
  fetchLibraryPolicy,
  fetchStudentLoansByEmail,
  fetchStudentProfileByEmail,
  fetchStudentRemindersByEmail,
  linkStudentUid,
} from '../../lib/libraryService';
import {
  DEFAULT_POLICY,
  formatReadableDate,
  getLoanTimingState,
  reminderTypeLabel,
} from '../../lib/libraryUtils';
import type {
  BookRecord,
  LibraryPolicy,
  LoanRecord,
  PortalMode,
  ReminderRecord,
  StudentRecord,
  StudentTab,
} from '../../types/library';
import { BookCover } from '../BookCover';

interface StudentPortalProps {
  onSwitchPortal: (portal: PortalMode) => void;
}

export function StudentPortal({ onSwitchPortal }: StudentPortalProps) {
  const {
    user,
    authReady,
    isAdmin,
    signingIn,
    authError,
    signInWithGoogle,
    signOut,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<StudentTab>('borrowed');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [studentProfile, setStudentProfile] = useState<StudentRecord | null>(null);
  const [allStudentsForPreview, setAllStudentsForPreview] = useState<StudentRecord[]>([]);
  const [previewStudentEmail, setPreviewStudentEmail] = useState<string>('');

  const [loans, setLoans] = useState<LoanRecord[]>([]);
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [policy, setPolicy] = useState<LibraryPolicy>(DEFAULT_POLICY);

  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogCategory, setCatalogCategory] = useState('all');
  const [loading, setLoading] = useState(true);
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);

  // Load catalog + student profile + loans + reminders
  useEffect(() => {
    if (!authReady || !user) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const [policyData, booksSnap] = await Promise.all([
          fetchLibraryPolicy(),
          getDocs(query(collection(db, 'books'), limit(200))),
        ]);

        if (cancelled) return;
        setPolicy(policyData);
        setBooks(
          booksSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BookRecord, 'id'>) }))
        );

        let targetEmail = (user?.email || '').toLowerCase();

        if (isAdmin) {
          const stuSnap = await getDocs(query(collection(db, 'students'), limit(100)));
          const list = stuSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<StudentRecord, 'id'>),
          }));
          if (!cancelled) {
            setAllStudentsForPreview(list);
          }
          if (previewStudentEmail) {
            targetEmail = previewStudentEmail.toLowerCase();
          } else {
            const ownMatch = list.find((s) => s.email.toLowerCase() === targetEmail);
            if (!ownMatch && list.length > 0) {
              targetEmail = list[0].email.toLowerCase();
              if (!cancelled) setPreviewStudentEmail(targetEmail);
            }
          }
        }

        const [profile, studentLoans, studentReminders] = await Promise.all([
          fetchStudentProfileByEmail(targetEmail),
          fetchStudentLoansByEmail(targetEmail),
          fetchStudentRemindersByEmail(targetEmail),
        ]);

        if (cancelled) return;
        setStudentProfile(profile);
        setLoans(studentLoans);
        setReminders(studentReminders);

        if (profile && !isAdmin && user && !profile.uid) {
          linkStudentUid(profile.id, user.uid).catch(() => undefined);
        }
      } catch (err) {
        if (!cancelled) {
          handleFirestoreError(err, OperationType.GET, 'studentPortal');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, isAdmin, previewStudentEmail]);

  const activeLoans = useMemo(
    () =>
      loans
        .filter((l) => l.status !== 'returned')
        .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '')),
    [loans]
  );

  const pastLoans = useMemo(
    () =>
      loans
        .filter((l) => l.status === 'returned')
        .sort((a, b) => (b.returnedDate || '').localeCompare(a.returnedDate || '')),
    [loans]
  );

  const urgentLoans = useMemo(
    () =>
      activeLoans.filter((l) => {
        const t = getLoanTimingState(l, policy.firstReminderDays);
        return t.isDueSoon || t.isOverdue;
      }),
    [activeLoans, policy.firstReminderDays]
  );

  const unreadRemindersCount = useMemo(
    () => reminders.filter((r) => r.status !== 'acknowledged').length,
    [reminders]
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const b of books) if (b.category) set.add(b.category);
    return Array.from(set).sort();
  }, [books]);

  const filteredBooks = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return books.filter((b) => {
      if (catalogCategory !== 'all' && b.category !== catalogCategory) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.isbn.toLowerCase().includes(q)
      );
    });
  }, [books, catalogSearch, catalogCategory]);

  const handleAcknowledge = async (remId: string) => {
    setAcknowledgingId(remId);
    try {
      await acknowledgeReminder(remId);
      setReminders((prev) =>
        prev.map((r) => (r.id === remId ? { ...r, status: 'acknowledged' } : r))
      );
    } finally {
      setAcknowledgingId(null);
    }
  };

  // ---------- Student Sign-In Gate ----------
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8F5EE] flex items-center justify-center p-6">
        <div className="text-sm text-[#475569]">Loading Student Portal...</div>
      </div>
    );
  }

  if (!user) {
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
            onClick={() => onSwitchPortal('admin')}
            className="text-sm font-medium text-[#132238] hover:underline cursor-pointer"
          >
            Admin Console
          </button>
        </div>

        <div className="max-w-md w-full mx-auto bg-white border border-[#E3DDD0] rounded-2xl p-8">
          <div className="w-11 h-11 rounded-xl bg-[#EAF1EC] text-[#3D6347] flex items-center justify-center mb-5">
            <GraduationCap className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-[#132238]">Student Library Portal</h1>
          <p className="text-sm text-[#475569] mt-2 leading-relaxed">
            Sign in with your campus Google email to view your issued books, return due-date
            countdowns, automatic reminders, and live shelf availability.
          </p>

          {authError && (
            <div className="mt-4 p-3 rounded-lg bg-[#FCECEC] text-[#A62B2B] text-xs leading-relaxed">
              {authError}
            </div>
          )}

          <button
            type="button"
            disabled={signingIn}
            onClick={signInWithGoogle}
            className="mt-6 w-full py-2.5 px-4 rounded-lg bg-[#3D6347] hover:bg-[#315139] text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
          >
            {signingIn ? 'Signing In...' : 'Sign In with College Google Account'}
          </button>
        </div>

        <div className="text-center text-xs text-[#64748B]">
          Smart Library · Student Circulation &amp; Reminder Portal
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: StudentTab; label: string; icon: typeof BookOpen; count?: number }> = [
    { id: 'borrowed', label: 'Borrowed Books', icon: BookOpen, count: activeLoans.length },
    { id: 'reminders', label: 'Due Reminders', icon: Bell, count: unreadRemindersCount },
    { id: 'catalog', label: 'Library Catalog', icon: Search },
    { id: 'history', label: 'Borrow History', icon: History },
  ];

  return (
    <div className="min-h-screen bg-[#F8F5EE] text-[#132238] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 bg-white border-r border-[#E3DDD0] flex-col justify-between">
        <div>
          <div className="px-6 py-5 border-b border-[#E3DDD0]">
            <button
              type="button"
              onClick={() => onSwitchPortal('landing')}
              className="text-left cursor-pointer"
            >
              <span className="text-lg font-bold tracking-tight font-display text-[#132238]">
                Smart Library
              </span>
              <span className="block text-[11px] text-[#3D6347] font-medium mt-0.5">
                Student Portal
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
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#EAF1EC] text-[#132238]'
                      : 'text-[#475569] hover:text-[#132238] hover:bg-[#F8F5EE]'
                  }`}
                >
                  <span className="inline-flex items-center gap-3">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span className="text-xs font-mono-num font-semibold text-[#3D6347]">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-[#E3DDD0] space-y-3">
          {isAdmin && (
            <button
              type="button"
              onClick={() => onSwitchPortal('admin')}
              className="w-full px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-[#132238] hover:bg-[#1E3A5F] transition-colors cursor-pointer"
            >
              Return to Admin Console
            </button>
          )}
          <div className="px-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#132238] truncate">
                {studentProfile?.name || user.displayName || 'Student'}
              </p>
              <p className="text-[11px] font-mono-num text-[#64748B] truncate">
                {studentProfile?.libraryId || user.email}
              </p>
            </div>
            <button
              type="button"
              onClick={signOut}
              title="Sign Out"
              className="p-1.5 text-[#64748B] hover:text-[#132238] rounded-md cursor-pointer shrink-0"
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
            className="fixed inset-0 bg-[#132238]/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 bg-white border-r border-[#E3DDD0] flex flex-col justify-between z-10">
            <div>
              <div className="px-5 py-4 border-b border-[#E3DDD0] flex items-center justify-between">
                <span className="text-lg font-bold font-display text-[#132238]">Smart Library</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1 text-[#475569]"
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
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium ${
                        activeTab === item.id ? 'bg-[#EAF1EC] text-[#132238]' : 'text-[#475569]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-3">
                        <Icon className="w-4 h-4" />
                        <span>{item.label}</span>
                      </span>
                      {typeof item.count === 'number' && item.count > 0 && (
                        <span className="text-xs font-mono-num">{item.count}</span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>
            <div className="p-4 border-t border-[#E3DDD0] space-y-2">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => onSwitchPortal('admin')}
                  className="w-full py-2 text-xs font-medium text-white bg-[#132238] rounded-lg"
                >
                  Return to Admin Console
                </button>
              )}
              <button
                type="button"
                onClick={signOut}
                className="w-full text-left px-3 py-2 text-xs text-[#475569]"
              >
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-[#E3DDD0] px-6 py-4 flex flex-wrap items-center justify-between gap-4 sticky top-0 z-10">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#132238] rounded-lg cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-[#64748B]">
              <span>Student Portal</span>
              <span className="mx-2" aria-hidden="true">/</span>
              <span className="font-semibold text-[#132238]">
                {navItems.find((n) => n.id === activeTab)?.label}
              </span>
            </div>
          </div>

          {isAdmin && allStudentsForPreview.length > 0 && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[#64748B] whitespace-nowrap">Previewing as:</span>
              <select
                value={previewStudentEmail || studentProfile?.email || ''}
                onChange={(e) => setPreviewStudentEmail(e.target.value)}
                className="px-3 py-1.5 bg-[#F8F5EE] border border-[#D4CEC0] rounded-lg text-[#132238] font-medium focus:outline-none"
              >
                {allStudentsForPreview.map((s) => (
                  <option key={s.id} value={s.email}>
                    {s.libraryId} — {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </header>

        <main className="flex-1 p-6 max-w-6xl w-full mx-auto space-y-6">
          {/* Student ID Card Summary */}
          {!loading && !studentProfile ? (
            <div className="bg-white border border-[#E3DDD0] rounded-xl p-6">
              <h2 className="text-lg font-semibold text-[#132238]">
                Library ID Card Not Linked Yet
              </h2>
              <p className="text-sm text-[#475569] mt-1.5 leading-relaxed">
                No student library card matches{' '}
                <span className="font-semibold text-[#132238]">{user.email}</span>. Ask your
                campus librarian to add or import your email in Student Management, or browse the
                available catalog below.
              </p>
            </div>
          ) : (
            studentProfile && (
              <div className="bg-white border border-[#E3DDD0] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-mono-num font-semibold text-[#3D6347]">
                    Library ID · {studentProfile.libraryId}
                  </p>
                  <h1 className="text-xl font-bold text-[#132238] mt-1">
                    {studentProfile.name}
                  </h1>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    {studentProfile.department || 'Registered Student'} · {studentProfile.email}
                  </p>
                </div>

                <div className="flex items-center gap-6 text-sm">
                  <div>
                    <p className="text-xs text-[#64748B]">Borrowed</p>
                    <p className="text-lg font-bold font-mono-num text-[#132238]">
                      {activeLoans.length}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#64748B]">Due / Overdue</p>
                    <p
                      className={`text-lg font-bold font-mono-num ${
                        urgentLoans.length > 0 ? 'text-[#9A5B13]' : 'text-[#3D6347]'
                      }`}
                    >
                      {urgentLoans.length}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#64748B]">Returned</p>
                    <p className="text-lg font-bold font-mono-num text-[#132238]">
                      {pastLoans.length}
                    </p>
                  </div>
                </div>
              </div>
            )
          )}

          {/* Urgent Due / Overdue Alert Banner */}
          {urgentLoans.length > 0 && activeTab === 'borrowed' && (
            <div className="bg-[#FBF3E4] border border-[#EBD2A9] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-[#9A5B13] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-[#132238]">
                    {urgentLoans.length} borrowed book{urgentLoans.length === 1 ? '' : 's'} require
                    your attention
                  </p>
                  <p className="text-xs text-[#475569] mt-0.5">
                    Return books on or before their due date at the circulation desk to keep your
                    borrowing privileges clear.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('reminders')}
                className="text-xs font-semibold text-[#9A5B13] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                View Reminders ({reminders.length})
              </button>
            </div>
          )}

          {/* Active Borrowed Books */}
          {activeTab === 'borrowed' && (
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-[#132238]">
                Currently Borrowed Books
              </h2>
              {loading ? (
                <div className="bg-white border border-[#E3DDD0] rounded-xl p-10 text-center text-sm text-[#64748B]">
                  Loading borrowed records...
                </div>
              ) : activeLoans.length === 0 ? (
                <div className="bg-white border border-[#E3DDD0] rounded-xl p-10 text-center space-y-3">
                  <p className="text-sm text-[#64748B]">
                    You have no books currently checked out.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('catalog')}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#132238] rounded-lg hover:bg-[#1E3A5F] cursor-pointer"
                  >
                    Browse Library Catalog
                  </button>
                </div>
              ) : (
                <div className="grid md:grid-cols-2 gap-4">
                  {activeLoans.map((loan) => {
                    const timing = getLoanTimingState(loan, policy.firstReminderDays);
                    return (
                      <div
                        key={loan.id}
                        className="bg-white border border-[#E3DDD0] rounded-xl p-5 flex gap-4"
                      >
                        <BookCover
                          coverUrl={loan.bookCoverUrl}
                          title={loan.bookTitle}
                          author={loan.bookAuthor}
                          className="w-16 h-24"
                        />
                        <div className="flex-1 min-w-0 flex flex-col justify-between">
                          <div>
                            <h3 className="text-sm font-semibold text-[#132238] line-clamp-2">
                              {loan.bookTitle}
                            </h3>
                            <p className="text-xs text-[#475569] mt-0.5 truncate">
                              {loan.bookAuthor}
                            </p>
                          </div>

                          <div className="mt-4 pt-3 border-t border-[#F1ECE1] flex items-center justify-between gap-2 text-xs">
                            <div className="font-mono-num text-[#64748B]">
                              Due {formatReadableDate(loan.dueDate)}
                            </div>
                            <span
                              className={`font-semibold ${
                                timing.tone === 'crimson'
                                  ? 'text-[#A62B2B]'
                                  : timing.tone === 'amber'
                                  ? 'text-[#9A5B13]'
                                  : 'text-[#3D6347]'
                              }`}
                            >
                              {timing.label}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Student Reminders Inbox */}
          {activeTab === 'reminders' && (
            <div className="bg-white border border-[#E3DDD0] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E3DDD0] flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#132238]">
                  Automatic Due-Date Reminders
                </h2>
                <span className="text-xs text-[#64748B] font-mono-num">
                  {reminders.length} total
                </span>
              </div>
              <div className="divide-y divide-[#F1ECE1]">
                {reminders.length === 0 ? (
                  <div className="py-12 px-6 text-center text-sm text-[#64748B]">
                    No reminders have been sent to your account.
                  </div>
                ) : (
                  reminders.map((rem) => (
                    <div
                      key={rem.id}
                      className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs">
                          <span
                            className={`font-semibold ${
                              rem.reminderType === 'overdue_alert'
                                ? 'text-[#A62B2B]'
                                : rem.reminderType === 'due_tomorrow' ||
                                  rem.reminderType === 'due_today'
                                ? 'text-[#9A5B13]'
                                : 'text-[#132238]'
                            }`}
                          >
                            {reminderTypeLabel(rem.reminderType)}
                          </span>
                          <span aria-hidden="true" className="text-[#94A3B8]">·</span>
                          <span className="font-mono-num text-[#64748B]">
                            Due {formatReadableDate(rem.dueDate)}
                          </span>
                        </div>
                        <p className="text-sm text-[#132238] leading-relaxed">{rem.message}</p>
                      </div>

                      <div className="shrink-0">
                        {rem.status === 'acknowledged' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3D6347]">
                            <CheckCircle2 className="w-4 h-4" />
                            Acknowledged
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={acknowledgingId === rem.id}
                            onClick={() => handleAcknowledge(rem.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#132238] hover:bg-[#1E3A5F] rounded-lg cursor-pointer disabled:opacity-60"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            {acknowledgingId === rem.id ? 'Saving...' : 'Acknowledge'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Library Catalog Search */}
          {activeTab === 'catalog' && (
            <div className="space-y-5">
              <div className="bg-white border border-[#E3DDD0] rounded-xl p-4 flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder="Search catalog by title, author, or ISBN..."
                    className="w-full pl-10 pr-4 py-2 text-sm bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                  />
                </div>
                <select
                  value={catalogCategory}
                  onChange={(e) => setCatalogCategory(e.target.value)}
                  className="px-3 py-2 text-sm bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                >
                  <option value="all">All Subjects</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredBooks.map((book) => (
                  <div
                    key={book.id}
                    className="bg-white border border-[#E3DDD0] rounded-xl p-5 flex gap-4"
                  >
                    <BookCover
                      coverUrl={book.coverUrl}
                      title={book.title}
                      author={book.author}
                      className="w-16 h-24"
                    />
                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        <p className="text-xs text-[#64748B] truncate">
                          {book.category}
                          {book.shelfCode ? ` · Shelf ${book.shelfCode}` : ''}
                        </p>
                        <h3 className="text-sm font-semibold text-[#132238] mt-1 line-clamp-2">
                          {book.title}
                        </h3>
                        <p className="text-xs text-[#475569] mt-0.5 truncate">{book.author}</p>
                      </div>
                      <div className="mt-3 pt-2.5 border-t border-[#F1ECE1] text-xs font-mono-num">
                        <span
                          className={`font-semibold ${
                            book.availableQuantity > 0 ? 'text-[#3D6347]' : 'text-[#A62B2B]'
                          }`}
                        >
                          {book.availableQuantity > 0
                            ? `${book.availableQuantity} of ${book.totalQuantity} available`
                            : 'All copies issued'}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Borrow History */}
          {activeTab === 'history' && (
            <div className="bg-white border border-[#E3DDD0] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E3DDD0]">
                <h2 className="text-base font-semibold text-[#132238]">
                  Returned Book History
                </h2>
              </div>
              <div className="divide-y divide-[#F1ECE1]">
                {pastLoans.length === 0 ? (
                  <div className="py-12 px-6 text-center text-sm text-[#64748B]">
                    No returned books in your history yet.
                  </div>
                ) : (
                  pastLoans.map((loan) => (
                    <div
                      key={loan.id}
                      className="px-5 py-4 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#132238] truncate">
                          {loan.bookTitle}
                        </p>
                        <p className="text-xs text-[#64748B] mt-0.5">
                          {loan.bookAuthor} · Issued {formatReadableDate(loan.issuedDate)}
                        </p>
                      </div>
                      <span className="text-xs font-medium text-[#3D6347] font-mono-num shrink-0">
                        Returned {formatReadableDate(loan.returnedDate)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
