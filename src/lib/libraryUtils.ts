import type { LibraryPolicy, LoanRecord, ReminderType } from '../types/library';

export const DEFAULT_POLICY: LibraryPolicy = {
  defaultLoanDays: 14,
  firstReminderDays: 3,
  urgentReminderDays: 1,
  autoSweepEnabled: true,
  reminderSignature: 'University Central Library · Circulation Desk',
};

export function toIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  return toIsoDate(dt);
}

export function diffCalendarDays(targetIso: string, fromIso: string = toIsoDate()): number {
  const [ty, tm, td] = targetIso.split('-').map(Number);
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const t = new Date(ty, (tm || 1) - 1, td || 1).getTime();
  const f = new Date(fy, (fm || 1) - 1, fd || 1).getTime();
  return Math.round((t - f) / (1000 * 60 * 60 * 24));
}

export function formatReadableDate(iso: string | undefined): string {
  if (!iso) return '—';
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return iso;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function getLoanTimingState(
  loan: LoanRecord,
  firstReminderDays = 3,
  todayIso: string = toIsoDate()
): {
  isReturned: boolean;
  isOverdue: boolean;
  isDueSoon: boolean;
  daysDelta: number;
  label: string;
  tone: 'sage' | 'amber' | 'crimson' | 'navy';
} {
  if (loan.status === 'returned') {
    return {
      isReturned: true,
      isOverdue: false,
      isDueSoon: false,
      daysDelta: 0,
      label: `Returned ${formatReadableDate(loan.returnedDate)}`,
      tone: 'sage',
    };
  }

  const daysDelta = diffCalendarDays(loan.dueDate, todayIso);
  if (daysDelta < 0) {
    const overdueDays = Math.abs(daysDelta);
    return {
      isReturned: false,
      isOverdue: true,
      isDueSoon: false,
      daysDelta,
      label: `${overdueDays} ${overdueDays === 1 ? 'day' : 'days'} overdue`,
      tone: 'crimson',
    };
  }
  if (daysDelta === 0) {
    return {
      isReturned: false,
      isOverdue: false,
      isDueSoon: true,
      daysDelta: 0,
      label: 'Due today',
      tone: 'amber',
    };
  }
  if (daysDelta <= firstReminderDays) {
    return {
      isReturned: false,
      isOverdue: false,
      isDueSoon: true,
      daysDelta,
      label: daysDelta === 1 ? 'Due tomorrow' : `Due in ${daysDelta} days`,
      tone: 'amber',
    };
  }
  return {
    isReturned: false,
    isOverdue: false,
    isDueSoon: false,
    daysDelta,
    label: `Due in ${daysDelta} days`,
    tone: 'navy',
  };
}

export function evaluateDueReminderStage(
  loan: LoanRecord,
  policy: LibraryPolicy,
  todayIso: string = toIsoDate()
): ReminderType | null {
  if (loan.status === 'returned') return null;
  const daysLeft = diffCalendarDays(loan.dueDate, todayIso);

  if (daysLeft < 0) return 'overdue_alert';
  if (daysLeft === 0) return 'due_today';
  if (daysLeft <= policy.urgentReminderDays) return 'due_tomorrow';
  if (daysLeft <= policy.firstReminderDays) return 'due_3_days';
  return null;
}

export function buildReminderMessage(
  loan: LoanRecord,
  type: ReminderType,
  policy: LibraryPolicy,
  todayIso: string = toIsoDate()
): string {
  const daysDelta = diffCalendarDays(loan.dueDate, todayIso);
  const duePretty = formatReadableDate(loan.dueDate);

  switch (type) {
    case 'overdue_alert': {
      const overdue = Math.max(1, Math.abs(daysDelta));
      return `Overdue Notice: "${loan.bookTitle}" (ID ${loan.studentLibraryId}) was due on ${duePretty} (${overdue} ${overdue === 1 ? 'day' : 'days'} overdue). Please return it to the circulation desk promptly. — ${policy.reminderSignature}`;
    }
    case 'due_today':
      return `Return Due Today: Your borrowed book "${loan.bookTitle}" is due back today (${duePretty}). Please return or request an extension at the desk. — ${policy.reminderSignature}`;
    case 'due_tomorrow':
      return `Urgent Reminder: "${loan.bookTitle}" is due tomorrow (${duePretty}). Return on time to keep your borrowing record clear. — ${policy.reminderSignature}`;
    case 'due_3_days':
      return `Upcoming Due Date: "${loan.bookTitle}" is due in ${Math.max(1, daysDelta)} days (${duePretty}). — ${policy.reminderSignature}`;
    case 'manual_notice':
    default:
      return `Library Notice for ${loan.studentName} (${loan.studentLibraryId}): Please review your loan for "${loan.bookTitle}", due on ${duePretty}. — ${policy.reminderSignature}`;
  }
}

export function reminderTypeLabel(type: ReminderType | string | undefined): string {
  switch (type) {
    case 'due_3_days':
      return 'Advance Reminder';
    case 'due_tomorrow':
      return 'Urgent (1-Day)';
    case 'due_today':
      return 'Due Today';
    case 'overdue_alert':
      return 'Overdue Alert';
    case 'manual_notice':
      return 'Librarian Notice';
    default:
      return 'Reminder';
  }
}

export function sanitizeLibraryId(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 40);
}

export function sanitizeDocId(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
}
