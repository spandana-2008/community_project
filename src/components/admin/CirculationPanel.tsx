import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Bell,
  CalendarPlus,
  Check,
  Search,
  X,
} from 'lucide-react';
import type {
  BookRecord,
  LibraryPolicy,
  LoanRecord,
  StudentRecord,
} from '../../types/library';
import {
  dispatchManualReminder,
  extendLoanDueDate,
  issueBookToStudent,
  returnLoanedBook,
} from '../../lib/libraryService';
import {
  addDaysToIso,
  formatReadableDate,
  getLoanTimingState,
  toIsoDate,
} from '../../lib/libraryUtils';

interface CirculationPanelProps {
  books: BookRecord[];
  students: StudentRecord[];
  loans: LoanRecord[];
  policy: LibraryPolicy;
  initialIssueOpen?: boolean;
  onCloseInitialIssue?: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function CirculationPanel({
  books,
  students,
  loans,
  policy,
  initialIssueOpen = false,
  onCloseInitialIssue,
  onNotify,
}: CirculationPanelProps) {
  const [filterTab, setFilterTab] = useState<'all' | 'active' | 'due_soon' | 'overdue' | 'returned'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [issueOpen, setIssueOpen] = useState(initialIssueOpen);
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [selectedBookId, setSelectedBookId] = useState('');
  const [issuedDate, setIssuedDate] = useState(toIsoDate());
  const [dueDate, setDueDate] = useState(addDaysToIso(toIsoDate(), policy.defaultLoanDays));
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [extendLoan, setExtendLoan] = useState<LoanRecord | null>(null);
  const [extendDate, setExtendDate] = useState('');

  React.useEffect(() => {
    if (initialIssueOpen) {
      setIssueOpen(true);
      const today = toIsoDate();
      setIssuedDate(today);
      setDueDate(addDaysToIso(today, policy.defaultLoanDays));
    }
  }, [initialIssueOpen, policy.defaultLoanDays]);

  const booksMap = useMemo(() => {
    const map = new Map<string, BookRecord>();
    for (const b of books) map.set(b.id, b);
    return map;
  }, [books]);

  const availableBooks = useMemo(
    () => books.filter((b) => b.availableQuantity > 0),
    [books]
  );

  const matchingStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    const active = students.filter((s) => s.status === 'active');
    if (!q) return active;
    return active.filter(
      (s) =>
        s.libraryId.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q)
    );
  }, [students, studentSearch]);

  const filteredLoans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return loans
      .filter((loan) => {
        const timing = getLoanTimingState(loan, policy.firstReminderDays);
        if (filterTab === 'active' && loan.status === 'returned') return false;
        if (filterTab === 'due_soon' && !timing.isDueSoon) return false;
        if (filterTab === 'overdue' && !timing.isOverdue) return false;
        if (filterTab === 'returned' && loan.status !== 'returned') return false;

        if (!q) return true;
        return (
          loan.studentLibraryId.toLowerCase().includes(q) ||
          loan.studentName.toLowerCase().includes(q) ||
          loan.bookTitle.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.issuedDate || '').localeCompare(a.issuedDate || ''));
  }, [loans, filterTab, searchQuery, policy.firstReminderDays]);

  const closeIssueModal = () => {
    setIssueOpen(false);
    onCloseInitialIssue?.();
  };

  const handleIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const student = students.find((s) => s.id === selectedStudentId);
    const book = books.find((b) => b.id === selectedBookId);
    if (!student || !book) {
      onNotify('Please select both a student and an available book.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      await issueBookToStudent({
        book,
        student,
        issuedDate,
        dueDate,
        notes,
      });
      onNotify(`Issued "${book.title}" to ${student.name} (${student.libraryId}).`, 'success');
      setSelectedBookId('');
      setSelectedStudentId('');
      setNotes('');
      closeIssueModal();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to issue book.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReturn = async (loan: LoanRecord) => {
    try {
      await returnLoanedBook(loan, booksMap.get(loan.bookId));
      onNotify(`Marked "${loan.bookTitle}" as returned from ${loan.studentName}.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to return book.', 'error');
    }
  };

  const handleSendManualReminder = async (loan: LoanRecord) => {
    try {
      await dispatchManualReminder(loan, policy, 'email');
      onNotify(`Reminder notice logged & sent to ${loan.studentName} (${loan.studentEmail}).`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to send reminder.', 'error');
    }
  };

  const handleConfirmExtend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extendLoan || !extendDate) return;
    try {
      await extendLoanDueDate(extendLoan, extendDate);
      onNotify(`Updated due date for "${extendLoan.bookTitle}" to ${formatReadableDate(extendDate)}.`, 'success');
      setExtendLoan(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update due date.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white border border-[#E3DDD0] rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student ID, student, or book..."
              className="w-full pl-10 pr-4 py-2 text-sm bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg text-[#132238] placeholder:text-[#64748B] focus:outline-none focus:border-[#132238]"
            />
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F1ECE1] rounded-lg">
            {(
              [
                ['all', 'All'],
                ['active', 'Active'],
                ['due_soon', 'Due Soon'],
                ['overdue', 'Overdue'],
                ['returned', 'Returned'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterTab(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filterTab === key
                    ? 'bg-white text-[#132238]'
                    : 'text-[#475569] hover:text-[#132238]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            const today = toIsoDate();
            setIssuedDate(today);
            setDueDate(addDaysToIso(today, policy.defaultLoanDays));
            setIssueOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[#132238] text-white hover:bg-[#1E3A5F] transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start xl:self-auto"
        >
          <ArrowLeftRight className="w-4 h-4" />
          Issue Book
        </button>
      </div>

      {/* Circulation Table */}
      <div className="bg-white border border-[#E3DDD0] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E3DDD0] bg-[#F8F5EE]/70 text-xs font-semibold text-[#475569]">
                <th className="py-3 px-4">Student ID</th>
                <th className="py-3 px-4">Borrower</th>
                <th className="py-3 px-4">Book Title</th>
                <th className="py-3 px-4">Issued</th>
                <th className="py-3 px-4">Due Date</th>
                <th className="py-3 px-4">Loan Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1ECE1] text-sm">
              {filteredLoans.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 px-6 text-center text-[#64748B]">
                    No borrowing records match this filter.
                  </td>
                </tr>
              ) : (
                filteredLoans.map((loan) => {
                  const timing = getLoanTimingState(loan, policy.firstReminderDays);
                  return (
                    <tr key={loan.id} className="hover:bg-[#F8F5EE]/50 transition-colors">
                      <td className="py-3.5 px-4 font-mono-num text-xs font-semibold text-[#132238]">
                        {loan.studentLibraryId}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-[#132238]">{loan.studentName}</div>
                        <div className="text-xs text-[#64748B]">{loan.studentEmail}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-[#132238] line-clamp-1">
                          {loan.bookTitle}
                        </div>
                        <div className="text-xs text-[#64748B]">{loan.bookAuthor}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono-num text-[#475569] whitespace-nowrap">
                        {formatReadableDate(loan.issuedDate)}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono-num text-[#132238] whitespace-nowrap">
                        {formatReadableDate(loan.dueDate)}
                      </td>
                      <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            timing.tone === 'crimson'
                              ? 'text-[#A62B2B]'
                              : timing.tone === 'amber'
                              ? 'text-[#9A5B13]'
                              : timing.tone === 'sage'
                              ? 'text-[#3D6347]'
                              : 'text-[#132238]'
                          }`}
                        >
                          {timing.label}
                        </span>
                        {loan.reminderCount > 0 && (
                          <div className="text-[11px] text-[#64748B] font-mono-num mt-0.5">
                            {loan.reminderCount} reminder{loan.reminderCount === 1 ? '' : 's'}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          {loan.status !== 'returned' ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleReturn(loan)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#3D6347] hover:bg-[#315139] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Return
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setExtendLoan(loan);
                                  setExtendDate(addDaysToIso(loan.dueDate, 7));
                                }}
                                title="Extend Due Date"
                                className="p-1.5 text-[#475569] hover:text-[#132238] hover:bg-[#F1ECE1] rounded-md transition-colors cursor-pointer"
                              >
                                <CalendarPlus className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSendManualReminder(loan)}
                                title="Send Reminder Now"
                                className="p-1.5 text-[#9A5B13] hover:bg-[#FBF3E4] rounded-md transition-colors cursor-pointer"
                              >
                                <Bell className="w-4 h-4" />
                              </button>
                            </>
                          ) : (
                            <span className="text-xs text-[#64748B]">Completed</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Issue Book Modal */}
      {issueOpen && (
        <div className="fixed inset-0 z-50 bg-[#132238]/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E3DDD0] rounded-xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between pb-4 border-b border-[#F1ECE1]">
              <h3 className="text-lg font-semibold text-[#132238]">Issue Book to Student</h3>
              <button
                type="button"
                onClick={closeIssueModal}
                className="p-1.5 text-[#64748B] hover:text-[#132238] rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleIssueSubmit} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Find Student (Library ID or Name)
                </label>
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Type LIB-2026... or student name"
                  className="w-full px-3 py-2 text-sm bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg mb-2 focus:outline-none focus:border-[#132238]"
                />
                <select
                  required
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                >
                  <option value="">Select student...</option>
                  {matchingStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.libraryId} — {s.name} ({s.email})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Select Available Book
                </label>
                <select
                  required
                  value={selectedBookId}
                  onChange={(e) => setSelectedBookId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                >
                  <option value="">Select book...</option>
                  {availableBooks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title} ({b.availableQuantity} available · {b.isbn})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">
                    Issue Date
                  </label>
                  <input
                    type="date"
                    required
                    value={issuedDate}
                    onChange={(e) => {
                      setIssuedDate(e.target.value);
                      setDueDate(addDaysToIso(e.target.value, policy.defaultLoanDays));
                    }}
                    className="w-full px-3 py-2 text-sm font-mono-num bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">
                    Return Due Date
                  </label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-num bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Circulation Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Condition check or course reserve note..."
                  className="w-full px-3 py-2 text-sm bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-[#F1ECE1]">
                <button
                  type="button"
                  onClick={closeIssueModal}
                  className="px-4 py-2 text-sm font-medium text-[#475569] hover:text-[#132238] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 text-sm font-medium text-white bg-[#132238] hover:bg-[#1E3A5F] rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Issuing...' : 'Confirm Issue'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Extend Due Date Modal */}
      {extendLoan && (
        <div className="fixed inset-0 z-50 bg-[#132238]/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E3DDD0] rounded-xl max-w-sm w-full p-6">
            <div className="flex items-center justify-between pb-3 border-b border-[#F1ECE1]">
              <h3 className="text-base font-semibold text-[#132238]">Extend Return Date</h3>
              <button
                type="button"
                onClick={() => setExtendLoan(null)}
                className="p-1 text-[#64748B] hover:text-[#132238] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmExtend} className="mt-4 space-y-4">
              <p className="text-xs text-[#475569]">
                Extending <span className="font-semibold text-[#132238]">{extendLoan.bookTitle}</span>{' '}
                for {extendLoan.studentName} ({extendLoan.studentLibraryId}).
              </p>
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  New Due Date
                </label>
                <input
                  type="date"
                  required
                  value={extendDate}
                  onChange={(e) => setExtendDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-num bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setExtendLoan(null)}
                  className="px-3 py-1.5 text-sm text-[#475569] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-sm font-medium text-white bg-[#132238] rounded-lg hover:bg-[#1E3A5F] cursor-pointer"
                >
                  Update Due Date
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
