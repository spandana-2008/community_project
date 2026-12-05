import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { LoanRecord, StudentRecord } from '../../types/library';
import {
  bulkImportStudents,
  deleteStudentRecord,
  upsertStudent,
} from '../../lib/libraryService';
import {
  formatReadableDate,
  getLoanTimingState,
  sanitizeLibraryId,
} from '../../lib/libraryUtils';

interface StudentManagementProps {
  students: StudentRecord[];
  loans: LoanRecord[];
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

interface ParsedStudentRow {
  libraryId: string;
  name: string;
  email: string;
  phone: string;
  department: string;
  duplicate: boolean;
}

export function StudentManagement({ students, loans, onNotify }: StudentManagementProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentRecord | null>(null);
  const [historyStudent, setHistoryStudent] = useState<StudentRecord | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const [libraryId, setLibraryId] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [department, setDepartment] = useState('');
  const [status, setStatus] = useState<'active' | 'suspended'>('active');
  const [saving, setSaving] = useState(false);

  const [parsedRows, setParsedRows] = useState<ParsedStudentRow[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const existingLibraryIds = useMemo(
    () => new Set(students.map((s) => s.libraryId.toUpperCase())),
    [students]
  );

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.libraryId.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.department || '').toLowerCase().includes(q)
    );
  }, [students, searchQuery]);

  const studentLoansMap = useMemo(() => {
    const map = new Map<string, { active: number; overdue: number; total: number }>();
    for (const loan of loans) {
      const prev = map.get(loan.studentId) || { active: 0, overdue: 0, total: 0 };
      const timing = getLoanTimingState(loan);
      map.set(loan.studentId, {
        active: prev.active + (loan.status !== 'returned' ? 1 : 0),
        overdue: prev.overdue + (timing.isOverdue ? 1 : 0),
        total: prev.total + 1,
      });
    }
    return map;
  }, [loans]);

  const openCreateModal = () => {
    setEditingStudent(null);
    setLibraryId('');
    setName('');
    setEmail('');
    setPhone('');
    setDepartment('');
    setStatus('active');
    setModalOpen(true);
  };

  const openEditModal = (s: StudentRecord) => {
    setEditingStudent(s);
    setLibraryId(s.libraryId);
    setName(s.name);
    setEmail(s.email);
    setPhone(s.phone);
    setDepartment(s.department || '');
    setStatus(s.status);
    setModalOpen(true);
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await upsertStudent(
        {
          libraryId,
          name,
          email,
          phone,
          department,
          status,
        },
        editingStudent?.id
      );
      onNotify(
        editingStudent ? `Updated student record for ${name}.` : `Added ${name} (${sanitizeLibraryId(libraryId)}).`,
        'success'
      );
      setModalOpen(false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save student.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (s: StudentRecord) => {
    const counts = studentLoansMap.get(s.id);
    if (counts && counts.active > 0) {
      onNotify(`${s.name} still has ${counts.active} active book loan(s). Return them before deleting.`, 'error');
      return;
    }
    try {
      await deleteStudentRecord(s.id);
      onNotify(`Removed student ${s.name} (${s.libraryId}).`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete student.', 'error');
    }
  };

  const handleSpreadsheetUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);

    try {
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data, { type: 'array' });
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) {
        onNotify('Spreadsheet appears empty.', 'error');
        return;
      }
      const sheet = workbook.Sheets[firstSheet];
      const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

      const pickField = (row: Record<string, unknown>, keys: string[]): string => {
        for (const rowKey of Object.keys(row)) {
          const norm = rowKey.trim().toLowerCase().replace(/[\s_-]+/g, '');
          if (keys.includes(norm)) {
            return String(row[rowKey] ?? '').trim();
          }
        }
        return '';
      };

      const mapped: ParsedStudentRow[] = [];
      for (const row of jsonRows) {
        const rawId = pickField(row, ['libraryid', 'librarycard', 'cardno', 'idnumber', 'studentid', 'id']);
        const rawName = pickField(row, ['name', 'studentname', 'fullname']);
        const rawEmail = pickField(row, ['email', 'emailaddress', 'studentemail']);
        const rawPhone = pickField(row, ['phone', 'phonenumber', 'mobile', 'contact']);
        const rawDept = pickField(row, ['department', 'dept', 'major', 'program']);

        const cleanId = sanitizeLibraryId(rawId);
        if (cleanId.length >= 2 && rawName && rawEmail.includes('@')) {
          mapped.push({
            libraryId: cleanId,
            name: rawName,
            email: rawEmail.toLowerCase(),
            phone: rawPhone,
            department: rawDept,
            duplicate: existingLibraryIds.has(cleanId),
          });
        }
      }

      if (mapped.length === 0) {
        onNotify(
          'No valid rows found. Ensure columns include Library ID, Name, Email, and Phone.',
          'error'
        );
      }
      setParsedRows(mapped);
    } catch {
      onNotify('Could not parse file. Upload a valid CSV or Excel (.xlsx/.xls) file.', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmImport = async () => {
    if (parsedRows.length === 0) return;
    setImporting(true);
    try {
      const result = await bulkImportStudents(parsedRows, existingLibraryIds);
      onNotify(
        `Imported ${result.imported} student(s)${
          result.skippedDuplicates > 0 ? ` · skipped ${result.skippedDuplicates} existing ID(s)` : ''
        }.`,
        'success'
      );
      setParsedRows([]);
      setImportFileName('');
      setImportOpen(false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk import failed.', 'error');
    } finally {
      setImporting(false);
    }
  };

  const downloadSampleTemplate = () => {
    const csv = [
      'Library ID,Name,Email,Phone,Department',
      'LIB-2026-201,Priya Nair,priya.nair@college.edu,+1-555-204-1189,Computer Science',
      'LIB-2026-202,Lucas Bennett,lucas.bennett@college.edu,+1-555-204-8821,Architecture',
      'LIB-2026-203,Elena Rostova,elena.rostova@college.edu,+1-555-204-5504,Economics',
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'smart-library-students-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectedStudentHistory = useMemo(() => {
    if (!historyStudent) return [];
    return loans
      .filter((l) => l.studentId === historyStudent.id)
      .sort((a, b) => (b.issuedDate || '').localeCompare(a.issuedDate || ''));
  }, [historyStudent, loans]);

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white border border-[#E3DDD0] rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Library ID, name, email, or department..."
            className="w-full pl-10 pr-4 py-2 text-sm bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg text-[#132238] placeholder:text-[#64748B] focus:outline-none focus:border-[#132238]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-[#D4CEC0] bg-white text-[#132238] hover:bg-[#F8F5EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#3D6347]" />
            Import CSV / Excel
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[#132238] text-white hover:bg-[#1E3A5F] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Student
          </button>
        </div>
      </div>

      {/* Students Table */}
      <div className="bg-white border border-[#E3DDD0] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E3DDD0] bg-[#F8F5EE]/70 text-xs font-semibold text-[#475569]">
                <th className="py-3 px-4">Library ID</th>
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-4">Contact</th>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4 text-right">Active Loans</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1ECE1] text-sm">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 px-6 text-center text-[#64748B]">
                    {students.length === 0
                      ? 'No students registered yet. Add a student manually or import a CSV / Excel roster.'
                      : 'No students matched your search query.'}
                  </td>
                </tr>
              ) : (
                filteredStudents.map((s) => {
                  const counts = studentLoansMap.get(s.id) || { active: 0, overdue: 0, total: 0 };
                  return (
                    <tr key={s.id} className="hover:bg-[#F8F5EE]/50 transition-colors">
                      <td className="py-3.5 px-4 font-mono-num text-xs font-semibold text-[#132238]">
                        {s.libraryId}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-[#132238]">{s.name}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#475569]">
                        <div>{s.email}</div>
                        <div className="text-[#64748B] font-mono-num mt-0.5">{s.phone || '—'}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#475569]">
                        {s.department || 'General'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-num text-xs">
                        <span className="font-semibold text-[#132238]">{counts.active}</span>
                        <span className="text-[#64748B]"> / {counts.total} total</span>
                        {counts.overdue > 0 && (
                          <div className="text-[#A62B2B] font-medium">
                            {counts.overdue} overdue
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <span
                          className={`font-medium ${
                            s.status === 'active' ? 'text-[#3D6347]' : 'text-[#A62B2B]'
                          }`}
                        >
                          {s.status === 'active' ? 'Active' : 'Suspended'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setHistoryStudent(s)}
                            title="Borrowing History"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#132238] bg-[#F8F5EE] hover:bg-[#EAE3D5] rounded-md transition-colors cursor-pointer"
                          >
                            <History className="w-3.5 h-3.5" />
                            History
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(s)}
                            title="Edit Student"
                            className="p-1.5 text-[#475569] hover:text-[#132238] hover:bg-[#F1ECE1] rounded-md transition-colors cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(s)}
                            title="Delete Student"
                            className="p-1.5 text-[#64748B] hover:text-[#A62B2B] hover:bg-[#FCECEC] rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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

      {/* Add / Edit Student Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#132238]/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E3DDD0] rounded-xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between pb-4 border-b border-[#F1ECE1]">
              <h3 className="text-lg font-semibold text-[#132238]">
                {editingStudent ? 'Edit Student Record' : 'Register New Student'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-[#64748B] hover:text-[#132238] rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveStudent} className="mt-5 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">
                    Library ID Number
                  </label>
                  <input
                    type="text"
                    required
                    value={libraryId}
                    onChange={(e) => setLibraryId(e.target.value)}
                    placeholder="LIB-2026-105"
                    className="w-full px-3 py-2 text-sm font-mono-num bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">
                    Account Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'active' | 'suspended')}
                    className="w-full px-3 py-2 text-sm bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                  >
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ananya Sharma"
                  className="w-full px-3 py-2 text-sm bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ananya@college.edu"
                    className="w-full px-3 py-2 text-sm bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+1 (555) 480-2211"
                    className="w-full px-3 py-2 text-sm font-mono-num bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Department &amp; Year
                </label>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="Computer Science · Year 2"
                  className="w-full px-3 py-2 text-sm bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-[#F1ECE1]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-[#475569] hover:text-[#132238] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-medium text-white bg-[#132238] hover:bg-[#1E3A5F] rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : editingStudent ? 'Save Changes' : 'Register Student'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CSV / Excel Bulk Import Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 bg-[#132238]/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E3DDD0] rounded-xl max-w-2xl w-full p-6 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-[#F1ECE1]">
              <div>
                <h3 className="text-lg font-semibold text-[#132238]">
                  Import Student Library IDs
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Upload CSV, XLSX, or XLS sheets with columns: Library ID, Name, Email, Phone, Department
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="p-1.5 text-[#64748B] hover:text-[#132238] rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4 overflow-y-auto flex-1">
              <div className="border border-dashed border-[#C7C0B0] rounded-xl p-6 bg-[#F8F5EE]/60 text-center">
                <Upload className="w-7 h-7 text-[#3D6347] mx-auto mb-2" />
                <p className="text-sm font-medium text-[#132238]">
                  {importFileName ? `Loaded: ${importFileName}` : 'Select a CSV or Excel roster file'}
                </p>
                <p className="text-xs text-[#64748B] mt-1">
                  Supported formats: .csv, .xlsx, .xls
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                  <label className="px-4 py-2 text-xs font-medium text-white bg-[#132238] hover:bg-[#1E3A5F] rounded-lg cursor-pointer">
                    Choose File
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".csv,.xlsx,.xls"
                      onChange={handleSpreadsheetUpload}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={downloadSampleTemplate}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#132238] bg-white border border-[#D4CEC0] hover:bg-[#F1ECE1] rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Sample CSV Template
                  </button>
                </div>
              </div>

              {parsedRows.length > 0 && (
                <div>
                  <div className="flex items-center justify-between text-xs text-[#475569] mb-2">
                    <span>
                      Parsed {parsedRows.length} row(s) ·{' '}
                      {parsedRows.filter((r) => !r.duplicate).length} new,{' '}
                      {parsedRows.filter((r) => r.duplicate).length} duplicate(s) skipped
                    </span>
                  </div>
                  <div className="border border-[#E3DDD0] rounded-lg overflow-hidden max-h-60 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#F8F5EE] border-b border-[#E3DDD0] text-[#475569]">
                        <tr>
                          <th className="py-2 px-3">Library ID</th>
                          <th className="py-2 px-3">Name</th>
                          <th className="py-2 px-3">Email</th>
                          <th className="py-2 px-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1ECE1]">
                        {parsedRows.slice(0, 50).map((r, idx) => (
                          <tr key={`${r.libraryId}-${idx}`}>
                            <td className="py-2 px-3 font-mono-num font-medium">{r.libraryId}</td>
                            <td className="py-2 px-3">{r.name}</td>
                            <td className="py-2 px-3 text-[#64748B]">{r.email}</td>
                            <td className="py-2 px-3">
                              {r.duplicate ? (
                                <span className="text-[#9A5B13]">Already registered</span>
                              ) : (
                                <span className="text-[#3D6347] inline-flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Ready
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="pt-4 mt-4 border-t border-[#F1ECE1] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="px-4 py-2 text-sm font-medium text-[#475569] hover:text-[#132238] cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={importing || parsedRows.filter((r) => !r.duplicate).length === 0}
                onClick={handleConfirmImport}
                className="px-5 py-2 text-sm font-medium text-white bg-[#3D6347] hover:bg-[#315139] rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {importing
                  ? 'Importing...'
                  : `Import ${parsedRows.filter((r) => !r.duplicate).length} Student(s)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Student Borrowing History Drawer */}
      {historyStudent && (
        <div className="fixed inset-0 z-50 bg-[#132238]/50 backdrop-blur-xs flex justify-end">
          <div className="bg-white border-l border-[#E3DDD0] w-full max-w-lg h-full p-6 flex flex-col">
            <div className="flex items-start justify-between pb-4 border-b border-[#F1ECE1]">
              <div>
                <p className="text-xs font-mono-num text-[#3D6347] font-semibold">
                  {historyStudent.libraryId}
                </p>
                <h3 className="text-lg font-semibold text-[#132238] mt-0.5">
                  {historyStudent.name}
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  {historyStudent.email} · {historyStudent.phone || 'No phone'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryStudent(null)}
                className="p-1.5 text-[#64748B] hover:text-[#132238] rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-5 flex-1 overflow-y-auto space-y-3">
              {selectedStudentHistory.length === 0 ? (
                <div className="py-12 text-center text-sm text-[#64748B]">
                  This student has no borrowing history yet.
                </div>
              ) : (
                selectedStudentHistory.map((loan) => {
                  const timing = getLoanTimingState(loan);
                  return (
                    <div
                      key={loan.id}
                      className="border border-[#E3DDD0] rounded-lg p-4 bg-[#F8F5EE]/50"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-[#132238]">
                            {loan.bookTitle}
                          </p>
                          <p className="text-xs text-[#64748B] mt-0.5">{loan.bookAuthor}</p>
                        </div>
                        <span
                          className={`text-xs font-medium shrink-0 ${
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
                      </div>
                      <div className="mt-3 pt-2.5 border-t border-[#E3DDD0] flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569] font-mono-num">
                        <span>Issued {formatReadableDate(loan.issuedDate)}</span>
                        <span>Due {formatReadableDate(loan.dueDate)}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
