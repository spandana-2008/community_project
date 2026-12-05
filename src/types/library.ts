export type PortalMode = 'landing' | 'admin' | 'student';

export type AdminTab =
  | 'overview'
  | 'students'
  | 'books'
  | 'circulation'
  | 'reminders'
  | 'settings';

export type StudentTab = 'borrowed' | 'catalog' | 'reminders' | 'history';

export type LoanStatus = 'issued' | 'overdue' | 'returned';

export type ReminderType =
  | 'due_3_days'
  | 'due_tomorrow'
  | 'due_today'
  | 'overdue_alert'
  | 'manual_notice';

export type ReminderChannel = 'email' | 'sms' | 'portal';

export interface AdminUser {
  id: string;
  uid: string;
  email: string;
  name: string;
  role: 'super_admin' | 'librarian';
  createdAt?: unknown;
}

export interface StudentRecord {
  id: string;
  libraryId: string;
  name: string;
  email: string;
  phone: string;
  department?: string;
  uid?: string;
  status: 'active' | 'suspended';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BookRecord {
  id: string;
  title: string;
  author: string;
  isbn: string;
  category: string;
  shelfCode?: string;
  coverUrl?: string;
  description?: string;
  totalQuantity: number;
  availableQuantity: number;
  issuedQuantity: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LoanRecord {
  id: string;
  bookId: string;
  bookTitle: string;
  bookAuthor: string;
  bookIsbn?: string;
  bookCoverUrl?: string;
  studentId: string;
  studentLibraryId: string;
  studentName: string;
  studentEmail: string;
  studentPhone?: string;
  issuedDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  returnedDate?: string; // YYYY-MM-DD
  status: LoanStatus;
  reminderCount: number;
  lastReminderType?: string;
  lastReminderDate?: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReminderRecord {
  id: string;
  loanId: string;
  bookId: string;
  bookTitle: string;
  studentId: string;
  studentLibraryId: string;
  studentName: string;
  studentEmail: string;
  studentPhone?: string;
  reminderType: ReminderType;
  channel: ReminderChannel;
  status: 'sent' | 'acknowledged';
  dueDate: string;
  message: string;
  createdAt?: unknown;
}

export interface LibraryPolicy {
  defaultLoanDays: number;
  firstReminderDays: number;
  urgentReminderDays: number;
  autoSweepEnabled: boolean;
  reminderSignature: string;
  updatedAt?: unknown;
}
