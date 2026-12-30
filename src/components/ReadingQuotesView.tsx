import React, { useMemo, useState } from 'react';
import { BarChart3, Check, Plus, Quote as QuoteIcon, ShoppingBag, Trash2 } from 'lucide-react';
import { CATEGORY_CATALOG } from '../data/deweyCatalog';
import type { Book, Quote } from '../types';

interface ReadingQuotesViewProps {
  books: Book[];
  quotes: Quote[];
  onAddQuote: (book: Book, text: string, pageNumber: number, comment: string) => Promise<void>;
  onDeleteQuote: (quoteId: string) => Promise<void>;
  onMoveWishlistToLibrary: (book: Book) => Promise<void>;
  onOpenAdd: () => void;
}

export const ReadingQuotesView: React.FC<ReadingQuotesViewProps> = ({
  books,
  quotes,
  onAddQuote,
  onDeleteQuote,
  onMoveWishlistToLibrary,
  onOpenAdd,
}) => {
  const [subTab, setSubTab] = useState<'quotes' | 'wishlist' | 'stats'>('quotes');
  const [selectedBookId, setSelectedBookId] = useState(books[0]?.id || '');
  const [quoteText, setQuoteText] = useState('');
  const [pageNumber, setPageNumber] = useState('');
  const [comment, setComment] = useState('');

  const ownedBooks = useMemo(
    () => books.filter((b) => b.readingStatus !== 'wishlist'),
    [books]
  );

  const wishlistBooks = useMemo(
    () => books.filter((b) => b.readingStatus === 'wishlist'),
    [books]
  );

  const cheapestPrice = useMemo(() => {
    const prices = wishlistBooks.map((b) => b.wishlistPrice).filter((p) => p > 0);
    return prices.length > 0 ? Math.min(...prices) : 0;
  }, [wishlistBooks]);

  const wishlistTotal = useMemo(
    () => wishlistBooks.reduce((sum, b) => sum + (b.wishlistPrice || 0), 0),
    [wishlistBooks]
  );

  const stats = useMemo(() => {
    const total = ownedBooks.length;
    const finished = ownedBooks.filter((b) => b.readingStatus === 'finished').length;
    const reading = ownedBooks.filter((b) => b.readingStatus === 'reading').length;
    const loaned = ownedBooks.filter((b) => b.loanedTo.trim()).length;
    const locked = ownedBooks.filter((b) => b.placementLocked).length;
    const pagesRead = ownedBooks.reduce(
      (sum, b) =>
        sum + (b.readingStatus === 'finished' ? Math.max(b.pageCount, b.currentPage) : b.currentPage),
      0
    );

    const byCategory = CATEGORY_CATALOG.map((cat) => ({
      key: cat.key,
      label: cat.label,
      color: cat.color,
      count: ownedBooks.filter((b) => b.categoryKey === cat.key).length,
    }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count);

    return { total, finished, reading, loaned, locked, pagesRead, byCategory };
  }, [ownedBooks]);

  const handleSubmitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetBook = ownedBooks.find((b) => b.id === (selectedBookId || ownedBooks[0]?.id));
    if (!targetBook || !quoteText.trim()) return;
    await onAddQuote(targetBook, quoteText.trim(), Number(pageNumber) || 0, comment.trim());
    setQuoteText('');
    setPageNumber('');
    setComment('');
  };

  return (
    <section aria-label="الاقتباسات وقائمة الشراء والإحصائيات">
      <div className="page-hero">
        <div>
          <h1 className="page-title">الاقتباسات والأمنيات والإحصائيات</h1>
          <p className="page-subtitle">
            احفظ أجمل ما قرأت، وتابع الكتب التي تنوي اقتناءها وإحصائيات مكتبتك.
          </p>
        </div>
      </div>

      <div className="segmented" style={{ maxWidth: 460, marginBottom: 20 }}>
        <button
          type="button"
          className={subTab === 'quotes' ? 'active' : ''}
          onClick={() => setSubTab('quotes')}
        >
          <QuoteIcon size={14} style={{ verticalAlign: 'middle', marginLeft: 5 }} />
          الاقتباسات ({quotes.length})
        </button>
        <button
          type="button"
          className={subTab === 'wishlist' ? 'active' : ''}
          onClick={() => setSubTab('wishlist')}
        >
          <ShoppingBag size={14} style={{ verticalAlign: 'middle', marginLeft: 5 }} />
          الأمنيات ({wishlistBooks.length})
        </button>
        <button
          type="button"
          className={subTab === 'stats' ? 'active' : ''}
          onClick={() => setSubTab('stats')}
        >
          <BarChart3 size={14} style={{ verticalAlign: 'middle', marginLeft: 5 }} />
          الإحصائيات
        </button>
      </div>

      {subTab === 'quotes' && (
        <div className="section-grid" style={{ alignItems: 'start' }}>
          <div className="card">
            <h2 className="card-title">حفظ اقتباس جديد</h2>
            {ownedBooks.length === 0 ? (
              <p className="card-desc">أضف كتاباً أولاً لتتمكن من حفظ اقتباساتك منه.</p>
            ) : (
              <form onSubmit={handleSubmitQuote} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="form-field">
                  <label className="form-label">الكتاب</label>
                  <select
                    className="select"
                    value={selectedBookId || ownedBooks[0]?.id || ''}
                    onChange={(e) => setSelectedBookId(e.target.value)}
                  >
                    {ownedBooks.map((b) => (
                      <option key={b.id} value={b.id}>{b.title}</option>
                    ))}
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">نص الاقتباس *</label>
                  <textarea
                    className="textarea"
                    required
                    value={quoteText}
                    onChange={(e) => setQuoteText(e.target.value)}
                    placeholder="اكتب الاقتباس هنا..."
                  />
                </div>
                <div className="form-grid">
                  <div className="form-field">
                    <label className="form-label">رقم الصفحة</label>
                    <input
                      className="input"
                      type="number"
                      min={0}
                      value={pageNumber}
                      onChange={(e) => setPageNumber(e.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">ملاحظة</label>
                    <input
                      className="input"
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                    />
                  </div>
                </div>
                <button type="submit" className="btn btn-primary">
                  <Plus size={15} />
                  حفظ الاقتباس
                </button>
              </form>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {quotes.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', color: 'var(--ink-muted)' }}>
                لا توجد اقتباسات محفوظة بعد.
              </div>
            ) : (
              quotes.map((q) => (
                <article key={q.id} className="quote-card">
                  <p className="quote-text">«{q.text}»</p>
                  <div className="quote-meta">
                    <span>
                      <strong>{q.bookTitle}</strong>
                      {q.pageNumber > 0 ? ` • ص ${q.pageNumber}` : ''}
                      {q.comment ? ` — ${q.comment}` : ''}
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => void onDeleteQuote(q.id)}
                      aria-label="حذف"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      )}

      {subTab === 'wishlist' && (
        <div>
          <div className="stats-strip" style={{ maxWidth: 520 }}>
            <div className="stat-tile">
              <div className="stat-value">{wishlistBooks.length}</div>
              <div className="stat-label">كتب في قائمة الشراء</div>
            </div>
            <div className="stat-tile">
              <div className="stat-value">{wishlistTotal.toFixed(0)}</div>
              <div className="stat-label">الإجمالي التقريبي (ر.س)</div>
            </div>
          </div>

          {wishlistBooks.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: 34 }}>
              <p style={{ color: 'var(--ink-secondary)', margin: '0 0 12px' }}>
                قائمة الشراء فارغة. عند إضافة كتاب اختر الحالة «قائمة الشراء».
              </p>
              <button type="button" className="btn btn-primary btn-sm" onClick={onOpenAdd}>
                <Plus size={15} />
                إضافة كتاب لقائمة الشراء
              </button>
            </div>
          ) : (
            <div className="books-list-grid">
              {wishlistBooks.map((b) => {
                const isCheapest = cheapestPrice > 0 && b.wishlistPrice === cheapestPrice;
                return (
                  <div key={b.id} className="book-list-row">
                    <div className="mini-cover" style={{ background: b.coverColor || '#B8863B' }}>
                      {b.deweyCode || 'أمنية'}
                    </div>
                    <div>
                      <div style={{ fontWeight: 700 }}>{b.title}</div>
                      <div style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                        {b.author || 'مؤلف غير محدّد'}
                        {b.wishlistStore ? ` • ${b.wishlistStore}` : ''}
                      </div>
                      <div className="row-meta-pills">
                        {b.wishlistPrice > 0 && (
                          <span className={`pill ${isCheapest ? 'auto' : ''}`}>
                            {b.wishlistPrice} ر.س {isCheapest ? '(الأقل سعراً)' : ''}
                          </span>
                        )}
                        {b.wishlistUrl && (
                          <a
                            href={b.wishlistUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="pill"
                            style={{ textDecoration: 'none' }}
                          >
                            رابط المتجر
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="list-side">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => void onMoveWishlistToLibrary(b)}
                      >
                        <Check size={14} />
                        تم الشراء ← صنّفه في الرف
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'stats' && (
        <div>
          <div className="stats-strip">
            <div className="stat-tile">
              <div className="stat-value">{stats.total}</div>
              <div className="stat-label">إجمالي الكتب المملوكة</div>
            </div>
            <div className="stat-tile">
              <div className="stat-value">{stats.finished}</div>
              <div className="stat-label">كتب منتهية</div>
            </div>
            <div className="stat-tile">
              <div className="stat-value">{stats.reading}</div>
              <div className="stat-label">قيد القراءة</div>
            </div>
            <div className="stat-tile">
              <div className="stat-value">{stats.pagesRead.toLocaleString('ar-SA')}</div>
              <div className="stat-label">صفحة مقروءة</div>
            </div>
            <div className="stat-tile">
              <div className="stat-value">{stats.loaned}</div>
              <div className="stat-label">كتب معارة</div>
            </div>
            <div className="stat-tile">
              <div className="stat-value">{stats.locked}</div>
              <div className="stat-label">مثبّتة يدوياً</div>
            </div>
          </div>

          <div className="card">
            <h2 className="card-title">توزيع الكتب حسب التصنيف</h2>
            <div style={{ marginTop: 14 }}>
              {stats.byCategory.length === 0 ? (
                <p style={{ color: 'var(--ink-muted)', margin: 0 }}>لا توجد بيانات كافية بعد.</p>
              ) : (
                stats.byCategory.map((cat) => {
                  const pct = Math.round((cat.count / Math.max(1, stats.total)) * 100);
                  return (
                    <div key={cat.key} className="bar-row">
                      <span>{cat.label}</span>
                      <div className="bar-track">
                        <div
                          className="bar-fill"
                          style={{ width: `${pct}%`, background: cat.color }}
                        />
                      </div>
                      <span style={{ textAlign: 'left', fontWeight: 700 }}>{cat.count}</span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
