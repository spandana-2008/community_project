/**
 * Security Rule Verification Specification (Dirty Dozen Adversarial Matrix)
 * Matches security_spec.md invariants against firestore.rules.
 */

export interface RuleTestCase {
  id: string;
  description: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED' | 'ALLOWED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: RuleTestCase[] = [
  {
    id: 'DD-01',
    description: 'Unauthenticated read on /students/stu_01',
    collection: 'students',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    description: 'Unauthenticated list on /loans',
    collection: 'loans',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    description: 'Unverified email user reading /students',
    collection: 'students',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    description: 'Student A reading Student B profile',
    collection: 'students',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    description: 'Student A listing loans without studentEmail filter',
    collection: 'loans',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    description: 'Student attempting to create a book document',
    collection: 'books',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { title: 'Injected Book', availableQuantity: 1, issuedQuantity: 0, totalQuantity: 1 },
  },
  {
    id: 'DD-07',
    description: 'Student attempting to escalate privileges via /admins/{uid}',
    collection: 'admins',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'attacker', role: 'super_admin' },
  },
  {
    id: 'DD-08',
    description: 'Student updating own loan status to returned directly',
    collection: 'loans',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'returned' },
  },
  {
    id: 'DD-09',
    description: 'Student updating reminder with ghost field isAdmin: true',
    collection: 'reminders',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'acknowledged', isAdmin: true },
  },
  {
    id: 'DD-10',
    description: 'Admin creating book with negative availableQuantity',
    collection: 'books',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { availableQuantity: -1, issuedQuantity: 2, totalQuantity: 1 },
  },
  {
    id: 'DD-11',
    description: 'Admin creating student with forged createdAt != request.time',
    collection: 'students',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 'DD-12',
    description: 'Path ID poisoning with invalid characters or >128 chars',
    collection: 'books',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
];
