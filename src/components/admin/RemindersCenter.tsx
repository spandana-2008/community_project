import React, { useMemo, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Clock,
  Mail,
  Play,
  Search,
} from 'lucide-react';
import type {
  LibraryPolicy,
  LoanRecord,
  ReminderRecord,
} from '../../types/library';
import {
  evaluateDueReminderStage,
  formatReadableDate,
  reminderTypeLabel,
  toIsoDate,
} from '../../lib/libraryUtils';
import { saveLibraryPolicy } from '../../lib/libraryService';

interface RemindersCenterProps {
  loans: LoanRecord[];
  reminders: ReminderRecord[];
  policy: LibraryPolicy;
  sweeping: boolean;
  onRunSweep: () => Promise<void>;
  onPolicySaved: (next: LibraryPolicy) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function RemindersCenter({
  loans,
  reminders,
  policy,
  sweeping,
  onRunSweep,
  onPolicySaved,
  onNotify,
}: RemindersCenterProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');

  const [draftPolicy, setDraftPolicy] = useState<LibraryPolicy>(policy);
  const [savingPolicy, setSavingPolicy] = useState(false);

  React.useEffect(() => {
    setDraftPolicy(policy);
  }, [policy]);

  const pendingSweepLoans = useMemo(() => {
    const today = toIsoDate();
    return loans.filter((l) => {
      if (l.status === 'returned') return false;
      const stage = evaluateDueReminderStage(l, policy, today);
      if (!stage) return false;
      const alreadySent =
        l.lastReminderType === stage &&
        (stage !== 'overdue_alert' || l.lastReminderDate === today);
      return !alreadySent;
    });
  }, [loans, policy]);

  const filteredReminders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reminders.filter((r) => {
      if (typeFilter !== 'all' && r.reminderType !== typeFilter) return false;
      if (!q) return true;
      return (
        r.studentLibraryId.toLowerCase().includes(q) ||
        r.studentName.toLowerCase().includes(q) ||
        r.bookTitle.toLowerCase().includes(q) ||
        r.message.toLowerCase().includes(q)
      );
    });
  }, [reminders, searchQuery, typeFilter]);

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    try {
      await saveLibraryPolicy(draftPolicy);
      onPolicySaved(draftPolicy);
      onNotify('Automatic reminder schedule updated.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save policy.', 'error');
    } finally {
      setSavingPolicy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Engine Summary + Schedule Editor */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-[#E3DDD0] rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-lg bg-[#FBF3E4] text-[#9A5B13] flex items-center justify-center">
                <BellRing className="w-5 h-5" />
              </div>
              <span className="text-xs font-medium text-[#3D6347]">
                {policy.autoSweepEnabled ? 'Auto-Check Active' : 'Manual Mode'}
              </span>
            </div>
            <h3 className="text-lg font-semibold text-[#132238] mt-4">
              Automatic Reminder Engine
            </h3>
            <p className="text-sm text-[#475569] mt-1.5 leading-relaxed">
              Scans active circulation records for books within{' '}
              <span className="font-semibold text-[#132238] font-mono-num">
                {policy.firstReminderDays} days
              </span>{' '}
              of due date, due tomorrow, due today, or past due—preventing duplicate dispatches on
              the same stage.
            </p>
          </div>

          <div className="mt-6 pt-5 border-t border-[#F1ECE1] space-y-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#475569]">Loans queued for next reminder</span>
              <span className="font-bold font-mono-num text-[#132238]">
                {pendingSweepLoans.length}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#475569]">Total reminders dispatched</span>
              <span className="font-bold font-mono-num text-[#132238]">
                {reminders.length}
              </span>
            </div>

            <button
              type="button"
              disabled={sweeping}
              onClick={onRunSweep}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#132238] hover:bg-[#1E3A5F] rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Play className="w-4 h-4" />
              {sweeping
                ? 'Evaluating Active Loans...'
                : pendingSweepLoans.length > 0
                ? `Run Reminder Check (${pendingSweepLoans.length} Queued)`
                : 'Run Reminder Check Now'}
            </button>
          </div>
        </div>

        {/* Policy Rules Form */}
        <form
          onSubmit={handleSavePolicy}
          className="lg:col-span-7 bg-white border border-[#E3DDD0] rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-[#132238]">
                Reminder Cadence &amp; Loan Policy
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Customize default loan durations and advance warning thresholds
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#132238] cursor-pointer">
              <input
                type="checkbox"
                checked={draftPolicy.autoSweepEnabled}
                onChange={(e) =>
                  setDraftPolicy((p) => ({ ...p, autoSweepEnabled: e.target.checked }))
                }
                className="rounded border-[#C7C0B0] text-[#132238]"
              />
              Auto-run on Admin open
            </label>
          </div>

          <div className="grid sm:grid-cols-3 gap-4 pt-2">
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1">
                Default Loan (Days)
              </label>
              <input
                type="number"
                min={1}
                max={180}
                value={draftPolicy.defaultLoanDays}
                onChange={(e) =>
                  setDraftPolicy((p) => ({ ...p, defaultLoanDays: Number(e.target.value) }))
                }
                className="w-full px-3 py-2 text-sm font-mono-num bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1">
                Advance Alert (Days Before)
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={draftPolicy.firstReminderDays}
                onChange={(e) =>
                  setDraftPolicy((p) => ({ ...p, firstReminderDays: Number(e.target.value) }))
                }
                className="w-full px-3 py-2 text-sm font-mono-num bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1">
                Urgent Alert (Days Before)
              </label>
              <input
                type="number"
                min={0}
                max={14}
                value={draftPolicy.urgentReminderDays}
                onChange={(e) =>
                  setDraftPolicy((p) => ({ ...p, urgentReminderDays: Number(e.target.value) }))
                }
                className="w-full px-3 py-2 text-sm font-mono-num bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1">
              Notice Signature
            </label>
            <input
              type="text"
              value={draftPolicy.reminderSignature}
              onChange={(e) =>
                setDraftPolicy((p) => ({ ...p, reminderSignature: e.target.value }))
              }
              className="w-full px-3 py-2 text-sm bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
            />
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={savingPolicy}
              className="px-4 py-2 text-sm font-medium text-white bg-[#3D6347] hover:bg-[#315139] rounded-lg disabled:opacity-60 cursor-pointer"
            >
              {savingPolicy ? 'Saving Policy...' : 'Save Reminder Policy'}
            </button>
          </div>
        </form>
      </div>

      {/* Dispatch Log */}
      <div className="bg-white border border-[#E3DDD0] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[#E3DDD0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter reminders by student, ID, or book..."
              className="w-full pl-10 pr-4 py-2 text-sm bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
          >
            <option value="all">All Reminder Stages</option>
            <option value="due_3_days">Advance Reminder</option>
            <option value="due_tomorrow">Urgent (1-Day)</option>
            <option value="due_today">Due Today</option>
            <option value="overdue_alert">Overdue Alert</option>
            <option value="manual_notice">Librarian Notice</option>
          </select>
        </div>

        <div className="divide-y divide-[#F1ECE1]">
          {filteredReminders.length === 0 ? (
            <div className="py-12 px-6 text-center text-sm text-[#64748B]">
              No reminders dispatched yet. Run the automatic reminder check when loans approach due dates.
            </div>
          ) : (
            filteredReminders.map((rem) => (
              <div
                key={rem.id}
                className="p-4 hover:bg-[#F8F5EE]/50 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`font-semibold ${
                        rem.reminderType === 'overdue_alert'
                          ? 'text-[#A62B2B]'
                          : rem.reminderType === 'due_tomorrow' || rem.reminderType === 'due_today'
                          ? 'text-[#9A5B13]'
                          : 'text-[#132238]'
                      }`}
                    >
                      {reminderTypeLabel(rem.reminderType)}
                    </span>
                    <span aria-hidden="true" className="text-[#94A3B8]">·</span>
                    <span className="font-mono-num text-[#475569]">{rem.studentLibraryId}</span>
                    <span aria-hidden="true" className="text-[#94A3B8]">·</span>
                    <span className="font-medium text-[#132238]">{rem.studentName}</span>
                    <span aria-hidden="true" className="text-[#94A3B8]">·</span>
                    <span className="text-[#64748B] inline-flex items-center gap-1">
                      <Mail className="w-3 h-3" />
                      {rem.studentEmail}
                    </span>
                  </div>
                  <p className="text-sm text-[#132238] leading-relaxed">{rem.message}</p>
                </div>

                <div className="flex items-center gap-4 shrink-0 text-xs">
                  <div className="text-right font-mono-num text-[#64748B]">
                    <div>Due {formatReadableDate(rem.dueDate)}</div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 font-medium ${
                      rem.status === 'acknowledged' ? 'text-[#3D6347]' : 'text-[#475569]'
                    }`}
                  >
                    {rem.status === 'acknowledged' ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Acknowledged
                      </>
                    ) : (
                      <>
                        <Clock className="w-3.5 h-3.5" />
                        Sent
                      </>
                    )}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
