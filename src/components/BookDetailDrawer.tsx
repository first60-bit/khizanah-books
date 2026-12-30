import React, { useState } from 'react';
import {
  Edit3,
  Lock,
  MapPin,
  Quote as QuoteIcon,
  Sparkles,
  Star,
  Trash2,
  Unlock,
  UserCheck,
  X,
} from 'lucide-react';
import { READING_STATUS_LABELS } from '../data/deweyCatalog';
import { getShelfNeighbors } from '../engine/classifier';
import type { Book, Quote, ReadingStatus, Shelf } from '../types';

interface BookDetailDrawerProps {
  book: Book | null;
  books?: Book[];
  shelves: Shelf[];
  quotes: Quote[];
  onClose: () => void;
  onEdit: (book: Book) => void;
  onDelete: (bookId: string) => Promise<void>;
  onUpdateBook: (bookId: string, patch: Partial<Book>) => Promise<void>;
  onMoveBook: (book: Book, shelfId: string, lock: boolean) => Promise<void>;
  onAddQuote: (book: Book, text: string, pageNumber: number, comment: string) => Promise<void>;
  onDeleteQuote: (quoteId: string) => Promise<void>;
}

export const BookDetailDrawer: React.FC<BookDetailDrawerProps> = ({
  book,
  books = [],
  shelves,
  quotes,
  onClose,
  onEdit,
  onDelete,
  onUpdateBook,
  onMoveBook,
  onAddQuote,
  onDeleteQuote,
}) => {
  const [quoteText, setQuoteText] = useState('');
  const [quotePage, setQuotePage] = useState('');
  const [quoteComment, setQuoteComment] = useState('');
  const [borrowerName, setBorrowerName] = useState('');
  const [pageInput, setPageInput] = useState('');
  const [savingQuote, setSavingQuote] = useState(false);

  if (!book) return null;

  const shelf = shelves.find((s) => s.id === book.shelfId);
  const neighbors = book.shelfId
    ? getShelfNeighbors(book.shelfId, book.deweyCode, book.title, books, book.id)
    : { prevBookTitle: '', nextBookTitle: '', nextPosition: 1 };
  const bookQuotes = quotes.filter((q) => q.bookId === book.id);
  const pct =
    book.pageCount > 0
      ? Math.min(100, Math.round((book.currentPage / book.pageCount) * 100))
      : 0;

  const handleSaveQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quoteText.trim()) return;
    setSavingQuote(true);
    try {
      await onAddQuote(
        book,
        quoteText.trim(),
        Number(quotePage) || 0,
        quoteComment.trim()
      );
      setQuoteText('');
      setQuotePage('');
      setQuoteComment('');
    } finally {
      setSavingQuote(false);
    }
  };

  const handleLoan = async () => {
    if (!borrowerName.trim()) return;
    await onUpdateBook(book.id, {
      loanedTo: borrowerName.trim().slice(0, 120),
      loanDate: new Date().toISOString().slice(0, 10),
    });
    setBorrowerName('');
  };

  return (
    <div className="overlay drawer-overlay" role="dialog" aria-modal="true">
      <div
        style={{ flex: 1 }}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="drawer">
        <div className="modal-header">
          <h3 className="modal-title">بطاقة الكتاب</h3>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="icon-btn"
              onClick={() => onEdit(book)}
              title="تعديل الكتاب"
              aria-label="تعديل الكتاب"
            >
              <Edit3 size={16} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              aria-label="إغلاق"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ flex: 1 }}>
          {/* Hero */}
          <div style={{ display: 'flex', gap: 16 }}>
            <div
              className="book-cover-frame"
              style={{
                background: book.coverColor || '#1E4D3B',
                width: 98,
                height: 142,
                flexShrink: 0,
              }}
            >
              {book.coverUrl ? (
                <img src={book.coverUrl} alt={book.title} className="book-cover-img" />
              ) : (
                <>
                  <span className="cover-ornament">{book.deweyCode || '000'}</span>
                  <div className="cover-title" style={{ fontSize: '0.86rem' }}>
                    {book.title}
                  </div>
                  <div className="cover-author">{book.author}</div>
                </>
              )}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <h2 className="serif" style={{ margin: '0 0 4px', fontSize: '1.45rem', lineHeight: 1.25 }}>
                {book.title}
              </h2>
              <div style={{ color: 'var(--ink-secondary)', fontSize: '0.9rem', marginBottom: 4 }}>
                {book.author || 'مؤلف غير محدّد'}
              </div>
              {(book.editor || book.edition || (book.volumeCount || 1) > 1) && (
                <div style={{ color: 'var(--ink-muted)', fontSize: '0.79rem', marginBottom: 8, lineHeight: 1.5 }}>
                  {[
                    book.editor ? `تحقيق/ترجمة: ${book.editor}` : '',
                    book.edition ? `الطبعة: ${book.edition}` : '',
                    (book.volumeCount || 1) > 1 ? `${book.volumeCount} مجلدات` : '',
                  ]
                    .filter(Boolean)
                    .join(' • ')}
                </div>
              )}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span className="pill">{book.categoryLabel}</span>
                <span className="pill mono">ديوي {book.deweyCode || '000'}</span>
                <span className="pill">{READING_STATUS_LABELS[book.readingStatus]}</span>
                {(book.volumeCount || 1) > 1 && (
                  <span className="pill">{book.volumeCount} مجلد</span>
                )}
              </div>
              <div style={{ display: 'flex', gap: 4, marginTop: 10 }}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    style={{ background: 'none', border: 'none', padding: 2 }}
                    onClick={() => void onUpdateBook(book.id, { rating: star })}
                    aria-label={`تقييم ${star}`}
                  >
                    <Star
                      size={18}
                      fill={star <= book.rating ? '#D4A857' : 'none'}
                      color={star <= book.rating ? '#D4A857' : 'var(--ink-muted)'}
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Exact Location & Lock Control */}
          {book.readingStatus !== 'wishlist' && (
            <div className={`classify-box ${book.placementLocked ? 'manual' : ''}`} style={{ marginTop: 0 }}>
              <div className="classify-header">
                <span className="classify-badge">
                  <MapPin size={15} />
                  المكان الحالي في المكتبة
                </span>
                <button
                  type="button"
                  className={`btn btn-sm ${book.placementLocked ? 'btn-brass' : 'btn-secondary'}`}
                  onClick={() =>
                    void onUpdateBook(book.id, {
                      placementLocked: !book.placementLocked,
                    })
                  }
                >
                  {book.placementLocked ? (
                    <>
                      <Lock size={13} />
                      مثبّت يدوياً
                    </>
                  ) : (
                    <>
                      <Unlock size={13} />
                      تسكين آلي
                    </>
                  )}
                </button>
              </div>
              <div style={{ fontWeight: 700, fontSize: '0.94rem', marginBottom: 4 }}>
                {shelf
                  ? `${shelf.cabinetName ? `${shelf.cabinetName} ← ` : ''}${shelf.name}`
                  : 'غير مسكّن في رف'}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)', marginBottom: 8 }}>
                {book.placementLocked ? (
                  'لن يقوم التصنيف الآلي بنقل هذا الكتاب عند إعادة الترتيب.'
                ) : (
                  <>
                    <Sparkles size={12} style={{ verticalAlign: 'middle', marginLeft: 4 }} />
                    {book.classificationReason}
                  </>
                )}
              </div>
              {(neighbors.prevBookTitle || neighbors.nextBookTitle) && (
                <div style={{ fontSize: '0.79rem', color: 'var(--ink-secondary)', marginBottom: 8 }}>
                  <strong>موضعه على الرف:</strong>{' '}
                  {[
                    neighbors.prevBookTitle ? `بعد «${neighbors.prevBookTitle}»` : '',
                    neighbors.nextBookTitle ? `قبل «${neighbors.nextBookTitle}»` : '',
                  ]
                    .filter(Boolean)
                    .join(' • ')}
                </div>
              )}
              {book.locationNote && (
                <div style={{ fontSize: '0.8rem', marginBottom: 8 }}>
                  <strong>ملاحظة:</strong> {book.locationNote}
                </div>
              )}

              <div className="form-field">
                <label className="form-label">نقل سريع إلى رف آخر (يثبّت يدوياً)</label>
                <select
                  className="select"
                  value={book.shelfId}
                  onChange={(e) => void onMoveBook(book, e.target.value, true)}
                >
                  {shelves.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.cabinetName ? `${s.cabinetName} ← ` : ''}{s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Reading Status & Progress */}
          <div className="card" style={{ padding: 14 }}>
            <div className="form-grid">
              <div className="form-field">
                <label className="form-label">حالة القراءة</label>
                <select
                  className="select"
                  value={book.readingStatus}
                  onChange={(e) =>
                    void onUpdateBook(book.id, {
                      readingStatus: e.target.value as ReadingStatus,
                    })
                  }
                >
                  <option value="want_to_read">أريد قراءته</option>
                  <option value="reading">أقرأه حالياً</option>
                  <option value="finished">منتهي</option>
                  <option value="paused">متوقف مؤقتاً</option>
                  <option value="wishlist">قائمة الشراء</option>
                </select>
              </div>

              <div className="form-field">
                <label className="form-label">الصفحة الحالية ({pct}%)</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    max={book.pageCount || 50000}
                    value={pageInput}
                    onChange={(e) => setPageInput(e.target.value)}
                    placeholder={String(book.currentPage)}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      const val = Number(pageInput);
                      if (!Number.isNaN(val) && val >= 0) {
                        void onUpdateBook(book.id, {
                          currentPage: book.pageCount ? Math.min(book.pageCount, val) : val,
                          readingStatus:
                            book.pageCount && val >= book.pageCount
                              ? 'finished'
                              : val > 0
                              ? 'reading'
                              : book.readingStatus,
                        });
                        setPageInput('');
                      }
                    }}
                  >
                    حفظ
                  </button>
                </div>
              </div>
            </div>
            {book.pageCount > 0 && (
              <div className="capacity-bar" style={{ width: '100%', marginTop: 10 }}>
                <div
                  className="capacity-fill"
                  style={{ width: `${pct}%`, background: 'var(--accent-primary)' }}
                />
              </div>
            )}
          </div>

          {/* Lending Tracker */}
          {book.readingStatus !== 'wishlist' && (
            <div className="card" style={{ padding: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.9rem', marginBottom: 8 }}>
                <UserCheck size={15} />
                تتبّع الإعارة
              </div>
              {book.loanedTo ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: '0.86rem' }}>
                    معار إلى <strong>{book.loanedTo}</strong>
                    {book.loanDate ? ` منذ ${book.loanDate}` : ''}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void onUpdateBook(book.id, { loanedTo: '', loanDate: '' })}
                  >
                    تمت الاستعادة
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    className="input"
                    value={borrowerName}
                    onChange={(e) => setBorrowerName(e.target.value)}
                    placeholder="اسم المستعير..."
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void handleLoan()}
                  >
                    تسجيل إعارة
                  </button>
                </div>
              )}
            </div>
          )}

          {book.description && (
            <div>
              <div className="form-label" style={{ marginBottom: 4 }}>نبذة عن الكتاب</div>
              <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.7, color: 'var(--ink-secondary)' }}>
                {book.description}
              </p>
            </div>
          )}

          {/* Quotes Section */}
          <div className="card" style={{ padding: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.9rem', marginBottom: 10 }}>
              <QuoteIcon size={15} />
              اقتباسات الكتاب ({bookQuotes.length})
            </div>

            <form onSubmit={handleSaveQuote} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
              <textarea
                className="textarea"
                style={{ minHeight: 60 }}
                value={quoteText}
                onChange={(e) => setQuoteText(e.target.value)}
                placeholder="أضف اقتباساً أعجبك من هذا الكتاب..."
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  type="number"
                  style={{ width: 96 }}
                  value={quotePage}
                  onChange={(e) => setQuotePage(e.target.value)}
                  placeholder="ص..."
                />
                <input
                  className="input"
                  value={quoteComment}
                  onChange={(e) => setQuoteComment(e.target.value)}
                  placeholder="تعليق مختصر (اختياري)"
                />
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={savingQuote}
                >
                  حفظ
                </button>
              </div>
            </form>

            {bookQuotes.map((q) => (
              <div
                key={q.id}
                style={{
                  padding: 10,
                  borderRadius: 8,
                  background: 'var(--bg-subtle)',
                  marginBottom: 8,
                }}
              >
                <div className="serif" style={{ fontSize: '1.05rem', lineHeight: 1.6 }}>
                  «{q.text}»
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                  <span>
                    {q.pageNumber > 0 ? `صفحة ${q.pageNumber}` : 'بدون رقم صفحة'}
                    {q.comment ? ` • ${q.comment}` : ''}
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ padding: 4 }}
                    onClick={() => void onDeleteQuote(q.id)}
                    aria-label="حذف الاقتباس"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => {
              if (window.confirm(`هل تريد حذف كتاب «${book.title}» من المكتبة؟`)) {
                void onDelete(book.id).then(onClose);
              }
            }}
          >
            <Trash2 size={15} />
            حذف الكتاب
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            إغلاق
          </button>
        </div>
      </aside>
    </div>
  );
};
