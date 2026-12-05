import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  addDaysToIso,
  buildReminderMessage,
  DEFAULT_POLICY,
  diffCalendarDays,
  evaluateDueReminderStage,
  sanitizeDocId,
  sanitizeLibraryId,
  toIsoDate,
} from './libraryUtils';
import type {
  BookRecord,
  LibraryPolicy,
  LoanRecord,
  ReminderChannel,
  ReminderRecord,
  ReminderType,
  StudentRecord,
} from '../types/library';

// ---------- Cover Image Upload ----------

export async function uploadBookCoverFile(file: File): Promise<string> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    throw new Error('You must be signed in to upload a cover image.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.readAsDataURL(file);
  });

  const response = await fetch('/api/upload-cover', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ dataUrl }),
  });

  const result = (await response.json()) as { url?: string; error?: string };
  if (!response.ok || !result.url) {
    throw new Error(result.error || 'Cover image upload failed.');
  }
  return result.url;
}

// ---------- Policy Settings ----------

export async function fetchLibraryPolicy(): Promise<LibraryPolicy> {
  const path = 'settings/libraryPolicy';
  try {
    const snap = await getDoc(doc(db, 'settings', 'libraryPolicy'));
    if (!snap.exists()) {
      return DEFAULT_POLICY;
    }
    const data = snap.data() as Partial<LibraryPolicy>;
    return {
      defaultLoanDays: typeof data.defaultLoanDays === 'number' ? data.defaultLoanDays : DEFAULT_POLICY.defaultLoanDays,
      firstReminderDays: typeof data.firstReminderDays === 'number' ? data.firstReminderDays : DEFAULT_POLICY.firstReminderDays,
      urgentReminderDays: typeof data.urgentReminderDays === 'number' ? data.urgentReminderDays : DEFAULT_POLICY.urgentReminderDays,
      autoSweepEnabled: typeof data.autoSweepEnabled === 'boolean' ? data.autoSweepEnabled : DEFAULT_POLICY.autoSweepEnabled,
      reminderSignature: typeof data.reminderSignature === 'string' ? data.reminderSignature : DEFAULT_POLICY.reminderSignature,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveLibraryPolicy(policy: LibraryPolicy): Promise<void> {
  const path = 'settings/libraryPolicy';
  try {
    await setDoc(doc(db, 'settings', 'libraryPolicy'), {
      defaultLoanDays: Math.max(1, Math.min(180, Math.round(policy.defaultLoanDays))),
      firstReminderDays: Math.max(1, Math.min(30, Math.round(policy.firstReminderDays))),
      urgentReminderDays: Math.max(0, Math.min(14, Math.round(policy.urgentReminderDays))),
      autoSweepEnabled: Boolean(policy.autoSweepEnabled),
      reminderSignature: policy.reminderSignature.trim().slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ---------- Students CRUD & Bulk Import ----------

export async function upsertStudent(
  input: Omit<StudentRecord, 'id' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const cleanLibraryId = sanitizeLibraryId(input.libraryId);
  if (cleanLibraryId.length < 2) {
    throw new Error('Library ID must contain at least 2 alphanumeric characters.');
  }

  const payload = {
    libraryId: cleanLibraryId,
    name: input.name.trim().slice(0, 120),
    email: input.email.trim().toLowerCase().slice(0, 254),
    phone: input.phone.trim().slice(0, 32),
    department: (input.department || '').trim().slice(0, 100),
    status: input.status,
    updatedAt: serverTimestamp(),
  };

  if (existingId) {
    const path = `students/${existingId}`;
    try {
      await updateDoc(doc(db, 'students', existingId), payload);
      return existingId;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  } else {
    const docId = sanitizeDocId(`stu_${cleanLibraryId}`);
    const path = `students/${docId}`;
    try {
      await setDoc(doc(db, 'students', docId), {
        ...payload,
        createdAt: serverTimestamp(),
      });
      return docId;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }
}

export async function deleteStudentRecord(studentId: string): Promise<void> {
  const path = `students/${studentId}`;
  try {
    await deleteDoc(doc(db, 'students', studentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function bulkImportStudents(
  rows: Array<{
    libraryId: string;
    name: string;
    email: string;
    phone: string;
    department?: string;
  }>,
  existingLibraryIds: Set<string>
): Promise<{ imported: number; skippedDuplicates: number }> {
  const toWrite: typeof rows = [];
  let skippedDuplicates = 0;
  const seen = new Set<string>(existingLibraryIds);

  for (const r of rows) {
    const cleanId = sanitizeLibraryId(r.libraryId);
    if (cleanId.length < 2 || !r.name.trim() || !r.email.includes('@')) {
      continue;
    }
    if (seen.has(cleanId)) {
      skippedDuplicates += 1;
      continue;
    }
    seen.add(cleanId);
    toWrite.push({ ...r, libraryId: cleanId });
  }

  // Chunk into batches of 350 writes
  for (let i = 0; i < toWrite.length; i += 350) {
    const chunk = toWrite.slice(i, i + 350);
    const batch = writeBatch(db);
    for (const row of chunk) {
      const docId = sanitizeDocId(`stu_${row.libraryId}`);
      batch.set(doc(db, 'students', docId), {
        libraryId: row.libraryId,
        name: row.name.trim().slice(0, 120),
        email: row.email.trim().toLowerCase().slice(0, 254),
        phone: row.phone.trim().slice(0, 32),
        department: (row.department || '').trim().slice(0, 100),
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'students');
    }
  }

  return { imported: toWrite.length, skippedDuplicates };
}

export async function linkStudentUid(studentId: string, uid: string): Promise<void> {
  const path = `students/${studentId}`;
  try {
    await updateDoc(doc(db, 'students', studentId), {
      uid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ---------- Books CRUD ----------

export async function saveBookRecord(
  input: {
    title: string;
    author: string;
    isbn: string;
    category: string;
    shelfCode?: string;
    coverUrl?: string;
    description?: string;
    totalQuantity: number;
  },
  existingBook?: BookRecord
): Promise<string> {
  const totalQty = Math.max(0, Math.min(10000, Math.round(input.totalQuantity)));

  if (existingBook) {
    const issuedQty = existingBook.issuedQuantity;
    if (totalQty < issuedQty) {
      throw new Error(`Total copies cannot be less than currently issued copies (${issuedQty}).`);
    }
    const availableQty = totalQty - issuedQty;
    const path = `books/${existingBook.id}`;
    try {
      await updateDoc(doc(db, 'books', existingBook.id), {
        title: input.title.trim().slice(0, 200),
        author: input.author.trim().slice(0, 150),
        isbn: input.isbn.trim().slice(0, 32),
        category: input.category.trim().slice(0, 60),
        shelfCode: (input.shelfCode || '').trim().slice(0, 40),
        coverUrl: (input.coverUrl || '').trim().slice(0, 500),
        description: (input.description || '').trim().slice(0, 1000),
        totalQuantity: totalQty,
        availableQuantity: availableQty,
        issuedQuantity: issuedQty,
        updatedAt: serverTimestamp(),
      });
      return existingBook.id;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  } else {
    const path = 'books';
    try {
      const ref = await addDoc(collection(db, 'books'), {
        title: input.title.trim().slice(0, 200),
        author: input.author.trim().slice(0, 150),
        isbn: input.isbn.trim().slice(0, 32),
        category: input.category.trim().slice(0, 60),
        shelfCode: (input.shelfCode || '').trim().slice(0, 40),
        coverUrl: (input.coverUrl || '').trim().slice(0, 500),
        description: (input.description || '').trim().slice(0, 1000),
        totalQuantity: totalQty,
        availableQuantity: totalQty,
        issuedQuantity: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return ref.id;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }
}

export async function deleteBookRecord(book: BookRecord): Promise<void> {
  if (book.issuedQuantity > 0) {
    throw new Error('Cannot delete a book while copies are actively issued to students.');
  }
  const path = `books/${book.id}`;
  try {
    await deleteDoc(doc(db, 'books', book.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------- Circulation: Issue & Return ----------

export async function issueBookToStudent(params: {
  book: BookRecord;
  student: StudentRecord;
  issuedDate: string;
  dueDate: string;
  notes?: string;
}): Promise<string> {
  const { book, student, issuedDate, dueDate, notes } = params;

  if (book.availableQuantity <= 0) {
    throw new Error(`No copies of "${book.title}" are currently available.`);
  }
  if (student.status === 'suspended') {
    throw new Error(`${student.name} (${student.libraryId}) currently has a suspended library account.`);
  }

  const loanRef = doc(collection(db, 'loans'));
  const bookRef = doc(db, 'books', book.id);
  const batch = writeBatch(db);

  const isAlreadyOverdue = diffCalendarDays(dueDate, toIsoDate()) < 0;

  batch.set(loanRef, {
    bookId: book.id,
    bookTitle: book.title.slice(0, 200),
    bookAuthor: book.author.slice(0, 150),
    bookIsbn: book.isbn.slice(0, 32),
    bookCoverUrl: (book.coverUrl || '').slice(0, 500),
    studentId: student.id,
    studentLibraryId: student.libraryId.slice(0, 40),
    studentName: student.name.slice(0, 120),
    studentEmail: student.email.slice(0, 254),
    studentPhone: (student.phone || '').slice(0, 32),
    issuedDate,
    dueDate,
    returnedDate: '',
    status: isAlreadyOverdue ? 'overdue' : 'issued',
    reminderCount: 0,
    lastReminderType: '',
    lastReminderDate: '',
    notes: (notes || '').trim().slice(0, 400),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(bookRef, {
    availableQuantity: Math.max(0, book.availableQuantity - 1),
    issuedQuantity: book.issuedQuantity + 1,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return loanRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'loans');
  }
}

export async function returnLoanedBook(loan: LoanRecord, book: BookRecord | undefined): Promise<void> {
  if (loan.status === 'returned') return;

  const batch = writeBatch(db);
  const todayIso = toIsoDate();

  batch.update(doc(db, 'loans', loan.id), {
    status: 'returned',
    returnedDate: todayIso,
    updatedAt: serverTimestamp(),
  });

  if (book) {
    batch.update(doc(db, 'books', book.id), {
      availableQuantity: Math.min(book.totalQuantity, book.availableQuantity + 1),
      issuedQuantity: Math.max(0, book.issuedQuantity - 1),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `loans/${loan.id}`);
  }
}

export async function extendLoanDueDate(loan: LoanRecord, newDueDate: string): Promise<void> {
  const isOverdue = diffCalendarDays(newDueDate, toIsoDate()) < 0;
  const path = `loans/${loan.id}`;
  try {
    await updateDoc(doc(db, 'loans', loan.id), {
      dueDate: newDueDate,
      status: isOverdue ? 'overdue' : 'issued',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ---------- Automatic Reminder Engine ----------

export async function dispatchManualReminder(
  loan: LoanRecord,
  policy: LibraryPolicy,
  channel: ReminderChannel = 'email',
  customMessage?: string
): Promise<void> {
  const todayIso = toIsoDate();
  const message =
    customMessage && customMessage.trim().length > 0
      ? customMessage.trim().slice(0, 600)
      : buildReminderMessage(loan, 'manual_notice', policy, todayIso);

  const batch = writeBatch(db);
  const reminderRef = doc(collection(db, 'reminders'));

  batch.set(reminderRef, {
    loanId: loan.id,
    bookId: loan.bookId,
    bookTitle: loan.bookTitle.slice(0, 200),
    studentId: loan.studentId,
    studentLibraryId: loan.studentLibraryId,
    studentName: loan.studentName,
    studentEmail: loan.studentEmail,
    studentPhone: loan.studentPhone || '',
    reminderType: 'manual_notice' as ReminderType,
    channel,
    status: 'sent',
    dueDate: loan.dueDate,
    message,
    createdAt: serverTimestamp(),
  });

  batch.update(doc(db, 'loans', loan.id), {
    reminderCount: (loan.reminderCount || 0) + 1,
    lastReminderType: 'manual_notice',
    lastReminderDate: todayIso,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'reminders');
  }
}

export async function runAutomaticReminderSweep(
  loans: LoanRecord[],
  policy: LibraryPolicy
): Promise<{ sentCount: number; markedOverdueCount: number }> {
  const todayIso = toIsoDate();
  const activeLoans = loans.filter((l) => l.status !== 'returned');
  if (activeLoans.length === 0) {
    return { sentCount: 0, markedOverdueCount: 0 };
  }

  const batch = writeBatch(db);
  let sentCount = 0;
  let markedOverdueCount = 0;

  for (const loan of activeLoans) {
    const stage = evaluateDueReminderStage(loan, policy, todayIso);
    const isPastDue = diffCalendarDays(loan.dueDate, todayIso) < 0;
    const needsOverdueStatusUpdate = isPastDue && loan.status !== 'overdue';

    // Avoid duplicate dispatch on the same stage and same day
    const alreadySentStageToday =
      stage !== null &&
      loan.lastReminderType === stage &&
      (stage !== 'overdue_alert' || loan.lastReminderDate === todayIso);

    if (stage && !alreadySentStageToday) {
      const reminderRef = doc(collection(db, 'reminders'));
      const message = buildReminderMessage(loan, stage, policy, todayIso);

      batch.set(reminderRef, {
        loanId: loan.id,
        bookId: loan.bookId,
        bookTitle: loan.bookTitle.slice(0, 200),
        studentId: loan.studentId,
        studentLibraryId: loan.studentLibraryId,
        studentName: loan.studentName,
        studentEmail: loan.studentEmail,
        studentPhone: loan.studentPhone || '',
        reminderType: stage,
        channel: 'email',
        status: 'sent',
        dueDate: loan.dueDate,
        message,
        createdAt: serverTimestamp(),
      });

      batch.update(doc(db, 'loans', loan.id), {
        status: isPastDue ? 'overdue' : loan.status,
        reminderCount: (loan.reminderCount || 0) + 1,
        lastReminderType: stage,
        lastReminderDate: todayIso,
        updatedAt: serverTimestamp(),
      });

      sentCount += 1;
      if (needsOverdueStatusUpdate) markedOverdueCount += 1;
    } else if (needsOverdueStatusUpdate) {
      batch.update(doc(db, 'loans', loan.id), {
        status: 'overdue',
        updatedAt: serverTimestamp(),
      });
      markedOverdueCount += 1;
    }
  }

  if (sentCount > 0 || markedOverdueCount > 0) {
    try {
      await batch.commit();
      const token = await auth.currentUser?.getIdToken();
      if (token && sentCount > 0) {
        await fetch('/api/reminders/dispatch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ count: sentCount }),
        }).catch(() => undefined);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'reminders');
    }
  }

  return { sentCount, markedOverdueCount };
}

export async function acknowledgeReminder(reminderId: string): Promise<void> {
  const path = `reminders/${reminderId}`;
  try {
    await updateDoc(doc(db, 'reminders', reminderId), {
      status: 'acknowledged',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ---------- Student Lookup Helpers ----------

export async function fetchStudentProfileByEmail(email: string): Promise<StudentRecord | null> {
  const path = 'students';
  try {
    const q = query(
      collection(db, 'students'),
      where('email', '==', email.toLowerCase()),
      limit(1)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    return { id: d.id, ...(d.data() as Omit<StudentRecord, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchStudentLoansByEmail(email: string): Promise<LoanRecord[]> {
  const path = 'loans';
  try {
    const q = query(
      collection(db, 'loans'),
      where('studentEmail', '==', email.toLowerCase()),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LoanRecord, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchStudentRemindersByEmail(email: string): Promise<ReminderRecord[]> {
  const path = 'reminders';
  try {
    const q = query(
      collection(db, 'reminders'),
      where('studentEmail', '==', email.toLowerCase()),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReminderRecord, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// ---------- Explicit Sample Data Seeder ----------

export async function seedSampleLibraryData(currentAdminEmail: string): Promise<void> {
  const today = toIsoDate();
  const batch = writeBatch(db);

  // Policy
  batch.set(doc(db, 'settings', 'libraryPolicy'), {
    defaultLoanDays: 14,
    firstReminderDays: 3,
    urgentReminderDays: 1,
    autoSweepEnabled: true,
    reminderSignature: 'University Central Library · Circulation Desk',
    updatedAt: serverTimestamp(),
  });

  // 5 Books with generated covers
  const books = [
    {
      id: 'book_algorithms_01',
      title: 'Algorithms & Computation: An Introduction to Computer Science',
      author: 'Dr. Evelyn Reed & Prof. Samuel Chen',
      isbn: '978-0-262-04630-5',
      category: 'Computer Science',
      shelfCode: 'CS-402-A',
      coverUrl: '/src/assets/images/cover_algorithms_1796479957837.jpg',
      description: 'Comprehensive undergraduate and graduate reference on graph algorithms, dynamic programming, and complexity bounds.',
      totalQuantity: 8,
      availableQuantity: 6,
      issuedQuantity: 2,
    },
    {
      id: 'book_architecture_02',
      title: 'Structure & Theory: An Architectural Enquiry',
      author: 'Eliza Reid & Maxwell Vance',
      isbn: '978-0-300-24112-9',
      category: 'Architecture',
      shelfCode: 'ARC-118-B',
      coverUrl: '/src/assets/images/cover_architecture_1796479959481.jpg',
      description: 'Monograph examining structural composition, spatial geometry, and modernist campus pavilions.',
      totalQuantity: 5,
      availableQuantity: 4,
      issuedQuantity: 1,
    },
    {
      id: 'book_biology_03',
      title: 'Molecular Biology & Ecology: An Integrated Approach',
      author: 'Dr. Eliza J. Reed & Prof. Julian T. Vance',
      isbn: '978-0-815-34464-3',
      category: 'Biological Sciences',
      shelfCode: 'BIO-210-C',
      coverUrl: '/src/assets/images/cover_biology_1796479958894.jpg',
      description: 'Second edition covering cellular genetics, metabolic signaling, and ecosystem resilience.',
      totalQuantity: 6,
      availableQuantity: 6,
      issuedQuantity: 0,
    },
    {
      id: 'book_economics_04',
      title: 'Macroeconomics & Quantitative Analysis',
      author: 'Evelyn R. Hayes, PhD & David L. Vance, PhD',
      isbn: '978-0-198-85421-0',
      category: 'Economics',
      shelfCode: 'ECN-305-A',
      coverUrl: '/src/assets/images/cover_economics_1796479959585.jpg',
      description: 'Empirical time-series models, monetary frameworks, and fiscal policy evaluation.',
      totalQuantity: 7,
      availableQuantity: 6,
      issuedQuantity: 1,
    },
    {
      id: 'book_literature_05',
      title: 'World Literature and Ethics: Moral Philosophy',
      author: 'Harper & Rowe Editorial Board',
      isbn: '978-0-143-12854-7',
      category: 'Humanities',
      shelfCode: 'HUM-104-D',
      coverUrl: '/src/assets/images/cover_literature_1796479959779.jpg',
      description: 'Annotated anthology pairing classic world literature with foundational essays in moral philosophy.',
      totalQuantity: 10,
      availableQuantity: 9,
      issuedQuantity: 1,
    },
  ];

  for (const b of books) {
    batch.set(doc(db, 'books', b.id), {
      title: b.title,
      author: b.author,
      isbn: b.isbn,
      category: b.category,
      shelfCode: b.shelfCode,
      coverUrl: b.coverUrl,
      description: b.description,
      totalQuantity: b.totalQuantity,
      availableQuantity: b.availableQuantity,
      issuedQuantity: b.issuedQuantity,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // 4 Students (including one linked to current user email for effortless Student Portal preview)
  const students = [
    {
      id: 'stu_LIB-2026-101',
      libraryId: 'LIB-2026-101',
      name: 'Aarav Kulkarni',
      email: currentAdminEmail.toLowerCase(),
      phone: '+1 (555) 234-8810',
      department: 'Computer Science · Year 3',
      status: 'active',
    },
    {
      id: 'stu_LIB-2026-102',
      libraryId: 'LIB-2026-102',
      name: 'Maya Lin-Sato',
      email: 'maya.sato@college.edu',
      phone: '+1 (555) 391-4420',
      department: 'Architecture · Year 4',
      status: 'active',
    },
    {
      id: 'stu_LIB-2026-103',
      libraryId: 'LIB-2026-103',
      name: 'Daniel Okafor',
      email: 'daniel.okafor@college.edu',
      phone: '+1 (555) 708-1934',
      department: 'Economics · Year 2',
      status: 'active',
    },
    {
      id: 'stu_LIB-2026-104',
      libraryId: 'LIB-2026-104',
      name: 'Clara Morales',
      email: 'clara.morales@college.edu',
      phone: '+1 (555) 612-9075',
      department: 'Humanities · Year 3',
      status: 'active',
    },
  ];

  for (const s of students) {
    batch.set(doc(db, 'students', s.id), {
      libraryId: s.libraryId,
      name: s.name,
      email: s.email,
      phone: s.phone,
      department: s.department,
      status: s.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // 5 Loans (due tomorrow, due in 2 days, overdue by 3 days, active 10 days, recently returned)
  const loans = [
    {
      id: 'loan_sample_01',
      bookId: books[0].id,
      bookTitle: books[0].title,
      bookAuthor: books[0].author,
      bookIsbn: books[0].isbn,
      bookCoverUrl: books[0].coverUrl,
      studentId: students[0].id,
      studentLibraryId: students[0].libraryId,
      studentName: students[0].name,
      studentEmail: students[0].email,
      studentPhone: students[0].phone,
      issuedDate: addDaysToIso(today, -13),
      dueDate: addDaysToIso(today, 1),
      returnedDate: '',
      status: 'issued',
      reminderCount: 1,
      lastReminderType: 'due_3_days',
      lastReminderDate: addDaysToIso(today, -2),
      notes: 'Term project reference copy',
    },
    {
      id: 'loan_sample_02',
      bookId: books[1].id,
      bookTitle: books[1].title,
      bookAuthor: books[1].author,
      bookIsbn: books[1].isbn,
      bookCoverUrl: books[1].coverUrl,
      studentId: students[1].id,
      studentLibraryId: students[1].libraryId,
      studentName: students[1].name,
      studentEmail: students[1].email,
      studentPhone: students[1].phone,
      issuedDate: addDaysToIso(today, -12),
      dueDate: addDaysToIso(today, 2),
      returnedDate: '',
      status: 'issued',
      reminderCount: 0,
      lastReminderType: '',
      lastReminderDate: '',
      notes: '',
    },
    {
      id: 'loan_sample_03',
      bookId: books[3].id,
      bookTitle: books[3].title,
      bookAuthor: books[3].author,
      bookIsbn: books[3].isbn,
      bookCoverUrl: books[3].coverUrl,
      studentId: students[2].id,
      studentLibraryId: students[2].libraryId,
      studentName: students[2].name,
      studentEmail: students[2].email,
      studentPhone: students[2].phone,
      issuedDate: addDaysToIso(today, -17),
      dueDate: addDaysToIso(today, -3),
      returnedDate: '',
      status: 'overdue',
      reminderCount: 2,
      lastReminderType: 'due_tomorrow',
      lastReminderDate: addDaysToIso(today, -4),
      notes: 'Pending return from honors seminar',
    },
    {
      id: 'loan_sample_04',
      bookId: books[4].id,
      bookTitle: books[4].title,
      bookAuthor: books[4].author,
      bookIsbn: books[4].isbn,
      bookCoverUrl: books[4].coverUrl,
      studentId: students[3].id,
      studentLibraryId: students[3].libraryId,
      studentName: students[3].name,
      studentEmail: students[3].email,
      studentPhone: students[3].phone,
      issuedDate: addDaysToIso(today, -4),
      dueDate: addDaysToIso(today, 10),
      returnedDate: '',
      status: 'issued',
      reminderCount: 0,
      lastReminderType: '',
      lastReminderDate: '',
      notes: '',
    },
    {
      id: 'loan_sample_05',
      bookId: books[0].id,
      bookTitle: books[0].title,
      bookAuthor: books[0].author,
      bookIsbn: books[0].isbn,
      bookCoverUrl: books[0].coverUrl,
      studentId: students[3].id,
      studentLibraryId: students[3].libraryId,
      studentName: students[3].name,
      studentEmail: students[3].email,
      studentPhone: students[3].phone,
      issuedDate: addDaysToIso(today, -15),
      dueDate: addDaysToIso(today, -1),
      returnedDate: today,
      status: 'returned',
      reminderCount: 1,
      lastReminderType: 'due_3_days',
      lastReminderDate: addDaysToIso(today, -4),
      notes: 'Returned in good condition',
    },
  ];

  for (const l of loans) {
    batch.set(doc(db, 'loans', l.id), {
      bookId: l.bookId,
      bookTitle: l.bookTitle,
      bookAuthor: l.bookAuthor,
      bookIsbn: l.bookIsbn,
      bookCoverUrl: l.bookCoverUrl,
      studentId: l.studentId,
      studentLibraryId: l.studentLibraryId,
      studentName: l.studentName,
      studentEmail: l.studentEmail,
      studentPhone: l.studentPhone,
      issuedDate: l.issuedDate,
      dueDate: l.dueDate,
      returnedDate: l.returnedDate,
      status: l.status,
      reminderCount: l.reminderCount,
      lastReminderType: l.lastReminderType,
      lastReminderDate: l.lastReminderDate,
      notes: l.notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // 2 Initial Reminder Logs
  batch.set(doc(db, 'reminders', 'rem_sample_01'), {
    loanId: loans[0].id,
    bookId: loans[0].bookId,
    bookTitle: loans[0].bookTitle,
    studentId: loans[0].studentId,
    studentLibraryId: loans[0].studentLibraryId,
    studentName: loans[0].studentName,
    studentEmail: loans[0].studentEmail,
    studentPhone: loans[0].studentPhone,
    reminderType: 'due_3_days',
    channel: 'email',
    status: 'sent',
    dueDate: loans[0].dueDate,
    message: `Upcoming Due Date: "${loans[0].bookTitle}" is due soon (${loans[0].dueDate}). — University Central Library · Circulation Desk`,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'reminders', 'rem_sample_02'), {
    loanId: loans[2].id,
    bookId: loans[2].bookId,
    bookTitle: loans[2].bookTitle,
    studentId: loans[2].studentId,
    studentLibraryId: loans[2].studentLibraryId,
    studentName: loans[2].studentName,
    studentEmail: loans[2].studentEmail,
    studentPhone: loans[2].studentPhone,
    reminderType: 'overdue_alert',
    channel: 'email',
    status: 'sent',
    dueDate: loans[2].dueDate,
    message: `Overdue Notice: "${loans[2].bookTitle}" (ID ${loans[2].studentLibraryId}) was due on ${loans[2].dueDate}. Please return it promptly. — University Central Library · Circulation Desk`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seedSampleLibraryData');
  }
}
