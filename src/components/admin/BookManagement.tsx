import React, { useMemo, useRef, useState } from 'react';
import {
  ImagePlus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { BookRecord } from '../../types/library';
import {
  deleteBookRecord,
  saveBookRecord,
  uploadBookCoverFile,
} from '../../lib/libraryService';
import { BookCover } from '../BookCover';

interface BookManagementProps {
  books: BookRecord[];
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

const PRESET_COVERS = [
  { label: 'Navy CS', url: '/src/assets/images/cover_algorithms_1796479957837.jpg' },
  { label: 'Cream Arch', url: '/src/assets/images/cover_architecture_1796479959481.jpg' },
  { label: 'Sage Bio', url: '/src/assets/images/cover_biology_1796479958894.jpg' },
  { label: 'Econ Navy', url: '/src/assets/images/cover_economics_1796479959585.jpg' },
  { label: 'Ivory Lit', url: '/src/assets/images/cover_literature_1796479959779.jpg' },
];

export function BookManagement({ books, onNotify }: BookManagementProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [availabilityFilter, setAvailabilityFilter] = useState<'all' | 'available' | 'issued_out'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingBook, setEditingBook] = useState<BookRecord | null>(null);

  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [isbn, setIsbn] = useState('');
  const [category, setCategory] = useState('Computer Science');
  const [shelfCode, setShelfCode] = useState('');
  const [totalQuantity, setTotalQuantity] = useState(5);
  const [coverUrl, setCoverUrl] = useState('');
  const [description, setDescription] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [saving, setSaving] = useState(false);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const b of books) {
      if (b.category) set.add(b.category);
    }
    return Array.from(set).sort();
  }, [books]);

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return books.filter((b) => {
      if (categoryFilter !== 'all' && b.category !== categoryFilter) return false;
      if (availabilityFilter === 'available' && b.availableQuantity <= 0) return false;
      if (availabilityFilter === 'issued_out' && b.availableQuantity > 0) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.isbn.toLowerCase().includes(q) ||
        (b.shelfCode || '').toLowerCase().includes(q)
      );
    });
  }, [books, searchQuery, categoryFilter, availabilityFilter]);

  const openCreateModal = () => {
    setEditingBook(null);
    setTitle('');
    setAuthor('');
    setIsbn('');
    setCategory('Computer Science');
    setShelfCode('');
    setTotalQuantity(5);
    setCoverUrl('');
    setDescription('');
    setModalOpen(true);
  };

  const openEditModal = (b: BookRecord) => {
    setEditingBook(b);
    setTitle(b.title);
    setAuthor(b.author);
    setIsbn(b.isbn);
    setCategory(b.category);
    setShelfCode(b.shelfCode || '');
    setTotalQuantity(b.totalQuantity);
    setCoverUrl(b.coverUrl || '');
    setDescription(b.description || '');
    setModalOpen(true);
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      onNotify('Cover image must be smaller than 2 MB.', 'error');
      return;
    }
    setUploadingCover(true);
    try {
      const uploadedUrl = await uploadBookCoverFile(file);
      setCoverUrl(uploadedUrl);
      onNotify('Book cover image uploaded.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to upload image.', 'error');
    } finally {
      setUploadingCover(false);
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const handleSaveBook = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveBookRecord(
        {
          title,
          author,
          isbn,
          category,
          shelfCode,
          coverUrl,
          description,
          totalQuantity: Number(totalQuantity),
        },
        editingBook || undefined
      );
      onNotify(
        editingBook ? `Updated "${title}".` : `Added "${title}" to catalog.`,
        'success'
      );
      setModalOpen(false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save book.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (b: BookRecord) => {
    try {
      await deleteBookRecord(b);
      onNotify(`Removed "${b.title}" from catalog.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete book.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white border border-[#E3DDD0] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, author, ISBN, or shelf code..."
              className="w-full pl-10 pr-4 py-2 text-sm bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg text-[#132238] placeholder:text-[#64748B] focus:outline-none focus:border-[#132238]"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg text-[#132238] focus:outline-none focus:border-[#132238]"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <div className="inline-flex items-center gap-1 p-1 bg-[#F1ECE1] rounded-lg self-start">
            <button
              type="button"
              onClick={() => setAvailabilityFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                availabilityFilter === 'all'
                  ? 'bg-white text-[#132238]'
                  : 'text-[#475569] hover:text-[#132238]'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setAvailabilityFilter('available')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                availabilityFilter === 'available'
                  ? 'bg-white text-[#132238]'
                  : 'text-[#475569] hover:text-[#132238]'
              }`}
            >
              In Stock
            </button>
            <button
              type="button"
              onClick={() => setAvailabilityFilter('issued_out')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                availabilityFilter === 'issued_out'
                  ? 'bg-white text-[#132238]'
                  : 'text-[#475569] hover:text-[#132238]'
              }`}
            >
              All Issued
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[#132238] text-white hover:bg-[#1E3A5F] transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start lg:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add Book
        </button>
      </div>

      {/* Books Grid */}
      {filteredBooks.length === 0 ? (
        <div className="bg-white border border-[#E3DDD0] rounded-xl p-12 text-center">
          <p className="text-sm text-[#64748B]">
            {books.length === 0
              ? 'No books in the library catalog yet. Add your first title or load the sample collection.'
              : 'No books match your current search and filters.'}
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredBooks.map((book) => (
            <div
              key={book.id}
              className="bg-white border border-[#E3DDD0] rounded-xl p-5 flex gap-4 hover:border-[#C7C0B0] transition-colors"
            >
              <BookCover
                coverUrl={book.coverUrl}
                title={book.title}
                author={book.author}
                className="w-20 h-28"
              />
              <div className="flex-1 min-w-0 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#64748B]">
                    <span className="truncate">{book.category}</span>
                    {book.shelfCode && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num shrink-0">{book.shelfCode}</span>
                      </>
                    )}
                  </div>
                  <h4 className="text-sm font-semibold text-[#132238] mt-1 line-clamp-2 leading-snug">
                    {book.title}
                  </h4>
                  <p className="text-xs text-[#475569] mt-1 truncate">{book.author}</p>
                  <p className="text-[11px] font-mono-num text-[#64748B] mt-1">
                    ISBN {book.isbn}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-[#F1ECE1] flex items-center justify-between gap-2">
                  <div className="text-xs font-mono-num">
                    <span
                      className={`font-semibold ${
                        book.availableQuantity > 0 ? 'text-[#3D6347]' : 'text-[#A62B2B]'
                      }`}
                    >
                      {book.availableQuantity} avail
                    </span>
                    <span className="text-[#64748B]">
                      {' '}
                      · {book.issuedQuantity} issued · {book.totalQuantity} total
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(book)}
                      title="Edit Book"
                      className="p-1.5 text-[#475569] hover:text-[#132238] hover:bg-[#F1ECE1] rounded-md transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(book)}
                      title="Delete Book"
                      className="p-1.5 text-[#64748B] hover:text-[#A62B2B] hover:bg-[#FCECEC] rounded-md transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Book Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#132238]/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E3DDD0] rounded-xl max-w-2xl w-full p-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-[#F1ECE1]">
              <h3 className="text-lg font-semibold text-[#132238]">
                {editingBook ? 'Edit Book Details' : 'Add New Book'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-[#64748B] hover:text-[#132238] rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBook} className="mt-5 space-y-5">
              <div className="grid sm:grid-cols-12 gap-5">
                {/* Cover Upload Column */}
                <div className="sm:col-span-4 space-y-3">
                  <label className="block text-xs font-medium text-[#475569]">
                    Book Cover
                  </label>
                  <div className="flex justify-center">
                    <BookCover
                      coverUrl={coverUrl}
                      title={title || 'Book Title'}
                      author={author || 'Author'}
                      className="w-32 h-44"
                    />
                  </div>
                  <label className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#132238] bg-[#F8F5EE] border border-[#D4CEC0] hover:bg-[#EAE3D5] rounded-lg cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5" />
                    {uploadingCover ? 'Uploading...' : 'Upload Image'}
                    <input
                      ref={coverInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleCoverUpload}
                      className="hidden"
                    />
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_COVERS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setCoverUrl(preset.url)}
                        className="px-2 py-1 text-[11px] bg-[#F1ECE1] hover:bg-[#E3DDD0] text-[#132238] rounded cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Metadata Fields */}
                <div className="sm:col-span-8 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[#475569] mb-1">
                      Book Title
                    </label>
                    <input
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Operating System Concepts"
                      className="w-full px-3 py-2 text-sm bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#475569] mb-1">
                      Author(s)
                    </label>
                    <input
                      type="text"
                      required
                      value={author}
                      onChange={(e) => setAuthor(e.target.value)}
                      placeholder="Abraham Silberschatz"
                      className="w-full px-3 py-2 text-sm bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#475569] mb-1">
                        ISBN
                      </label>
                      <input
                        type="text"
                        required
                        value={isbn}
                        onChange={(e) => setIsbn(e.target.value)}
                        placeholder="978-1-119-80036-1"
                        className="w-full px-3 py-2 text-sm font-mono-num bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#475569] mb-1">
                        Total Quantity
                      </label>
                      <input
                        type="number"
                        required
                        min={editingBook ? editingBook.issuedQuantity : 1}
                        max={10000}
                        value={totalQuantity}
                        onChange={(e) => setTotalQuantity(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm font-mono-num bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#475569] mb-1">
                        Category
                      </label>
                      <input
                        type="text"
                        required
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        placeholder="Computer Science"
                        className="w-full px-3 py-2 text-sm bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#475569] mb-1">
                        Shelf / Call Code
                      </label>
                      <input
                        type="text"
                        value={shelfCode}
                        onChange={(e) => setShelfCode(e.target.value)}
                        placeholder="CS-301-B"
                        className="w-full px-3 py-2 text-sm font-mono-num bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#475569] mb-1">
                      Description (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Brief catalog synopsis or edition note..."
                      className="w-full px-3 py-2 text-sm bg-[#F8F5EE] border border-[#E3DDD0] rounded-lg focus:outline-none focus:border-[#132238]"
                    />
                  </div>
                </div>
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
                  disabled={saving || uploadingCover}
                  className="px-5 py-2 text-sm font-medium text-white bg-[#132238] hover:bg-[#1E3A5F] rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : editingBook ? 'Save Changes' : 'Add to Catalog'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
