# Smart Library Firestore Security Specification

## 1. Data Invariants
1. **Admin Authority**: Only verified administrators (`spandana.1330@gmail.com` with `email_verified == true` or documents in `/admins/{uid}`) may create, update, or delete books, students, loans, or policy settings.
2. **PII Isolation**: Student profiles (`/students/{studentId}`), loans (`/loans/{loanId}`), and reminders (`/reminders/{reminderId}`) contain PII (`email`, `phone`, `libraryId`). Non-admin authenticated users may ONLY read/list documents where `resource.data.studentEmail` (or `resource.data.email` for `/students`) strictly matches `request.auth.token.email` AND `request.auth.token.email_verified == true`.
3. **Referential Integrity on Loans**: A loan document can only be created when both the referenced `/books/{bookId}` and `/students/{studentId}` documents exist.
4. **Inventory Consistency**: Book `availableQuantity + issuedQuantity` must equal `totalQuantity` and never be negative.
5. **Immutable Audit Fields & Server Timestamps**: `createdAt` must equal `request.time` on creation and remain unchanged on updates; `updatedAt` must equal `request.time` on updates.
6. **Student Action Scoping**: Students may only update their own `/reminders/{reminderId}` document to mark `status` as `'acknowledged'` (`affectedKeys().hasOnly(['status'])`), and may link their `uid` on their matching `/students/{studentId}` record (`affectedKeys().hasOnly(['uid', 'updatedAt'])`).

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated read on `/students/stu_01` -> `PERMISSION_DENIED`
2. Unauthenticated list on `/loans` -> `PERMISSION_DENIED`
3. Unverified email user reading `/students` -> `PERMISSION_DENIED`
4. Student A reading Student B's `/students/stu_b` -> `PERMISSION_DENIED`
5. Student A listing `/loans` without matching `studentEmail` -> `PERMISSION_DENIED`
6. Student attempting to create a `/books` document -> `PERMISSION_DENIED`
7. Student attempting to create an `/admins/{uid}` document (privilege escalation) -> `PERMISSION_DENIED`
8. Student updating `/loans/{loanId}` to mark `'returned'` themselves -> `PERMISSION_DENIED`
9. Student updating `/reminders/{reminderId}` with a ghost field `isAdmin: true` -> `PERMISSION_DENIED`
10. Admin creating a `/books/{bookId}` with negative `availableQuantity` -> `PERMISSION_DENIED`
11. Admin creating a `/students/{studentId}` with forged client `createdAt` != `request.time` -> `PERMISSION_DENIED`
12. Path ID poisoning with >128 char or special-character document ID -> `PERMISSION_DENIED`
