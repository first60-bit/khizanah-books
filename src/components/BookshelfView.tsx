import React, { useMemo, useState } from 'react';
import {
  AlignJustify,
  Camera,
  Columns3,
  LayoutGrid,
  Lock,
  MapPin,
  Plus,
  RefreshCw,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { READING_STATUS_LABELS } from '../data/deweyCatalog';
import { getShelfUsedVolumes, normalizeArabic } from '../engine/classifier';
import type {
  Book,
  LibraryFilter,
  LibraryViewMode,
  LocationMode,
  ReorgMove,
  Shelf,
} from '../types';

interface BookshelfViewProps {
  books: Book[];
  shelves: Shelf[];
  locationMode: LocationMode;
  searchQuery: string;
  onSelectBook: (book: Book) => void;
  onOpenAdd: () => void;
  onOpenScan: () => void;
  onPreviewReorg: () => ReorgMove[];
  onApplyReorg: (moves: ReorgMove[]) => Promise<void>;
  isPreviewMode: boolean;
}

const FILTERS: Array<{ id: LibraryFilter; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'reading', label: 'أقرأه حالياً' },
  { id: 'finished', label: 'منتهي' },
  { id: 'want_to_read', label: 'أريد قراءته' },
  { id: 'loaned', label: 'معار' },
  { id: 'auto', label: 'مصنّف آلياً' },
  { id: 'locked', label: 'مثبّت يدوياً' },
];

export const BookshelfView: React.FC<BookshelfViewProps> = ({
  books,
  shelves,
  locationMode,
  searchQuery,
  onSelectBook,
  onOpenAdd,
  onOpenScan,
  onPreviewReorg,
  onApplyReorg,
  isPreviewMode,
}) => {
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [viewMode, setViewMode] = useState<LibraryViewMode>('covers');
  const [reorgPlan, setReorgPlan] = useState<ReorgMove[] | null>(null);
  const [applying, setApplying] = useState(false);

  const shelfMap = useMemo(
    () => new Map(shelves.map((s) => [s.id, s])),
    [shelves]
  );

  const ownedBooks = useMemo(
    () => books.filter((b) => b.readingStatus !== 'wishlist'),
    [books]
  );

  const filteredBooks = useMemo(() => {
    const q = normalizeArabic(searchQuery);
    return ownedBooks.filter((book) => {
      if (filter === 'reading' && book.readingStatus !== 'reading') return false;
      if (filter === 'finished' && book.readingStatus !== 'finished') return false;
      if (filter === 'want_to_read' && book.readingStatus !== 'want_to_read') return false;
      if (filter === 'loaned' && !book.loanedTo.trim()) return false;
      if (filter === 'auto' && book.placementLocked) return false;
      if (filter === 'locked' && !book.placementLocked) return false;

      if (!q) return true;
      const shelf = shelfMap.get(book.shelfId);
      const haystack = normalizeArabic(
        `${book.title} ${book.author} ${book.editor || ''} ${book.edition || ''} ${book.categoryLabel} ${book.deweyCode} ${book.isbn} ${book.tags.join(' ')} ${shelf?.name || ''} ${shelf?.cabinetName || ''} ${book.locationNote}`
      );
      return haystack.includes(q);
    });
  }, [ownedBooks, filter, searchQuery, shelfMap]);

  const booksByShelf = useMemo(() => {
    const map = new Map<string, Book[]>();
    for (const s of shelves) map.set(s.id, []);
    const unassigned: Book[] = [];

    for (const b of filteredBooks) {
      if (b.shelfId && map.has(b.shelfId)) {
        map.get(b.shelfId)!.push(b);
      } else {
        unassigned.push(b);
      }
    }

    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          (a.positionInShelf || 0) - (b.positionInShelf || 0) ||
          a.deweyCode.localeCompare(b.deweyCode) ||
          a.title.localeCompare(b.title, 'ar')
      );
    }
    return { map, unassigned };
  }, [filteredBooks, shelves]);

  const groupedCabinets = useMemo(() => {
    const sortedShelves = [...shelves].sort((a, b) => a.sortOrder - b.sortOrder);
    if (locationMode === 'virtual') {
      return [
        {
          cabinetName: 'الرفوف الرقمية حسب التصنيف',
          room: 'عرض موضوعي',
          shelves: sortedShelves,
        },
      ];
    }

    const groups = new Map<string, { cabinetName: string; room: string; shelves: Shelf[] }>();
    for (const s of sortedShelves) {
      const key = s.cabinetName || (s.shelfType === 'virtual' ? 'رفوف رقمية' : 'الخزانة الرئيسية');
      if (!groups.has(key)) {
        groups.set(key, { cabinetName: key, room: s.room || '', shelves: [] });
      }
      groups.get(key)!.shelves.push(s);
    }
    return Array.from(groups.values());
  }, [shelves, locationMode]);

  const totalCount = ownedBooks.length;
  const lockedCount = ownedBooks.filter((b) => b.placementLocked).length;

  const handleOpenReorg = () => {
    const plan = onPreviewReorg();
    setReorgPlan(plan);
  };

  const handleConfirmReorg = async () => {
    if (!reorgPlan || reorgPlan.length === 0) {
      setReorgPlan(null);
      return;
    }
    setApplying(true);
    try {
      await onApplyReorg(reorgPlan);
      setReorgPlan(null);
    } finally {
      setApplying(false);
    }
  };

  const getProgressPercent = (book: Book) => {
    if (!book.pageCount || book.pageCount <= 0) return 0;
    return Math.min(100, Math.round((book.currentPage / book.pageCount) * 100));
  };

  const renderShelfAddress = (book: Book) => {
    const shelf = shelfMap.get(book.shelfId);
    if (!shelf) return 'بدون رف محدّد';
    if (locationMode === 'virtual') return shelf.name;
    const parts = [shelf.cabinetName, shelf.name].filter(Boolean);
    return parts.join(' ← ');
  };

  return (
    <section aria-label="رفوف المكتبة">
      <div className="page-hero">
        <div>
          <h1 className="page-title">مكتبتك على الرفوف</h1>
          <p className="page-subtitle">
            {totalCount} كتاب في {shelves.length} رف
            {lockedCount > 0 ? ` • ${lockedCount} مثبّت يدوياً في مكانه` : ''}
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {!isPreviewMode && totalCount > 0 && (
            <button
              type="button"
              className="btn btn-brass btn-sm"
              onClick={handleOpenReorg}
              id="reorg-library-btn"
            >
              <RefreshCw size={15} />
              <span>إعادة تصنيف الكتب الآلية</span>
            </button>
          )}
          <button
            type="button"
            className="btn btn-brass btn-sm"
            onClick={onOpenScan}
            id="hero-scan-cover-btn"
          >
            <Camera size={15} />
            <span>تصوير غلاف بالذكاء</span>
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onOpenAdd}
          >
            <Plus size={15} />
            <span>أضف كتاباً وصنّفه آلياً</span>
          </button>
        </div>
      </div>

      <div className="toolbar">
        <div className="filter-chips" role="tablist" aria-label="تصفية الكتب">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              className={`chip ${filter === f.id ? 'active' : ''}`}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="view-switcher" role="group" aria-label="طريقة العرض">
          <button
            type="button"
            className={viewMode === 'covers' ? 'active' : ''}
            onClick={() => setViewMode('covers')}
            title="عرض الأغلفة"
          >
            <LayoutGrid size={15} />
            أغلفة
          </button>
          <button
            type="button"
            className={viewMode === 'spines' ? 'active' : ''}
            onClick={() => setViewMode('spines')}
            title="عرض كعوب الكتب"
          >
            <Columns3 size={15} />
            كعوب
          </button>
          <button
            type="button"
            className={viewMode === 'list' ? 'active' : ''}
            onClick={() => setViewMode('list')}
            title="عرض القائمة"
          >
            <AlignJustify size={15} />
            قائمة
          </button>
        </div>
      </div>

      {/* Instant Search Locator */}
      {searchQuery.trim() && (
        <div className="locator-card">
          <p className="locator-title">
            <MapPin size={15} />
            نتائج تحديد الموقع ({filteredBooks.length})
          </p>
          {filteredBooks.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-muted)' }}>
              لم يُعثر على كتاب يطابق «{searchQuery}».
            </p>
          ) : (
            <div className="locator-list">
              {filteredBooks.slice(0, 6).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className="locator-item"
                  onClick={() => onSelectBook(b)}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {b.title}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', marginTop: 2 }}>
                      {renderShelfAddress(b)}
                    </div>
                  </div>
                  <span className="pill mono">{b.deweyCode || '—'}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* List View */}
      {viewMode === 'list' ? (
        <div className="books-list-grid">
          {filteredBooks.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: 36 }}>
              <p style={{ color: 'var(--ink-secondary)', margin: '0 0 12px' }}>
                لا توجد كتب مطابقة للعرض الحالي.
              </p>
              <button type="button" className="btn btn-primary" onClick={onOpenAdd}>
                <Plus size={16} />
                إضافة كتاب جديد
              </button>
            </div>
          ) : (
            filteredBooks.map((book) => (
              <button
                key={book.id}
                type="button"
                className="book-list-row"
                onClick={() => onSelectBook(book)}
              >
                <div
                  className="mini-cover"
                  style={{ background: book.coverColor || '#1E4D3B' }}
                >
                  {book.coverUrl ? (
                    <img src={book.coverUrl} alt="" />
                  ) : (
                    <span>{book.deweyCode || 'كتاب'}</span>
                  )}
                </div>

                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: '1rem' }}>{book.title}</div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: 2 }}>
                    {book.author || 'مؤلف غير محدّد'} • {book.categoryLabel}
                  </div>
                  <div className="row-meta-pills">
                    <span className="pill">
                      <MapPin size={12} />
                      {renderShelfAddress(book)}
                    </span>
                    <span className="pill mono">ديوي {book.deweyCode || '000'}</span>
                    {(book.volumeCount || 1) > 1 && (
                      <span className="pill">{book.volumeCount} مجلد</span>
                    )}
                    {book.placementLocked ? (
                      <span className="pill locked">
                        <Lock size={11} />
                        مثبّت يدوياً
                      </span>
                    ) : (
                      <span className="pill auto">
                        <Sparkles size={11} />
                        تسكين آلي
                      </span>
                    )}
                    {book.loanedTo && (
                      <span className="pill loaned">
                        <UserCheck size={11} />
                        معار: {book.loanedTo}
                      </span>
                    )}
                  </div>
                </div>

                <div className="list-side">
                  <span className="pill">{READING_STATUS_LABELS[book.readingStatus]}</span>
                </div>
              </button>
            ))
          )}
        </div>
      ) : (
        /* Cabinets & Wooden Shelves View */
        <>
          {groupedCabinets.map((cabinet) => {
            const shelvesToRender = cabinet.shelves.filter((shelf) => {
              if (!searchQuery.trim() && filter === 'all') return true;
              return (booksByShelf.map.get(shelf.id)?.length || 0) > 0;
            });

            if (shelvesToRender.length === 0) return null;

            return (
              <div className="cabinet-block" key={cabinet.cabinetName}>
                <div className="cabinet-header">
                  <h2 className="cabinet-name">
                    <span>{cabinet.cabinetName}</span>
                    {cabinet.room && <span className="cabinet-room">{cabinet.room}</span>}
                  </h2>
                </div>

                {shelvesToRender.map((shelf) => {
                  const shelfBooks = booksByShelf.map.get(shelf.id) || [];
                  const totalOnShelf = ownedBooks.filter((b) => b.shelfId === shelf.id).length;
                  const usedVolumes = getShelfUsedVolumes(shelf.id, ownedBooks);
                  const fillPct = Math.min(
                    100,
                    Math.round((usedVolumes / Math.max(1, shelf.capacity)) * 100)
                  );
                  const isFull = usedVolumes >= shelf.capacity;

                  return (
                    <div className="shelf-unit" key={shelf.id}>
                      <div className="shelf-meta">
                        <div className="shelf-label-group">
                          <span
                            className="shelf-dot"
                            style={{ background: shelf.color || '#1E4D3B' }}
                          />
                          <span className="shelf-name">{shelf.name}</span>
                          <span className="shelf-badge mono">
                            {String(shelf.deweyStart).padStart(3, '0')}–
                            {String(shelf.deweyEnd).padStart(3, '0')}
                          </span>
                          {shelf.shelfType === 'virtual' && (
                            <span className="shelf-badge">رف رقمي</span>
                          )}
                        </div>

                        <div className="shelf-capacity">
                          <span>
                            {totalOnShelf !== usedVolumes
                              ? `${totalOnShelf} كتاب • ${usedVolumes}/${shelf.capacity} مجلد`
                              : `${usedVolumes} / ${shelf.capacity} مجلد`}
                          </span>
                          <div className="capacity-bar">
                            <div
                              className="capacity-fill"
                              style={{
                                width: `${fillPct}%`,
                                background: isFull ? 'var(--accent-danger)' : shelf.color || 'var(--accent-primary)',
                              }}
                            />
                          </div>
                        </div>
                      </div>

                      <div
                        className={`shelf-books-row ${viewMode === 'spines' ? 'spines-mode' : ''}`}
                      >
                        {shelfBooks.length === 0 ? (
                          <div className="shelf-empty">
                            رف جاهز — سيُصنّف أي كتاب مناسب هنا آلياً
                          </div>
                        ) : viewMode === 'spines' ? (
                          shelfBooks.map((book, idx) => (
                            <button
                              key={book.id}
                              type="button"
                              className="book-spine-btn"
                              style={{
                                background: book.coverColor || shelf.color || '#1E4D3B',
                                height: `${132 + ((idx * 11) % 24)}px`,
                              }}
                              onClick={() => onSelectBook(book)}
                              title={`${book.title} — ${book.author}`}
                            >
                              <span className="spine-dewey">{book.deweyCode || '000'}</span>
                              <span className="spine-text">{book.title}</span>
                              {book.placementLocked ? (
                                <Lock size={11} />
                              ) : (
                                <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'rgba(255,255,255,0.4)' }} />
                              )}
                            </button>
                          ))
                        ) : (
                          shelfBooks.map((book) => {
                            const pct = getProgressPercent(book);
                            return (
                              <button
                                key={book.id}
                                type="button"
                                className="book-cover-btn"
                                onClick={() => onSelectBook(book)}
                              >
                                {book.placementLocked && (
                                  <span
                                    className="book-pin-badge"
                                    title="مثبّت يدوياً في هذا الرف"
                                  >
                                    <Lock size={11} />
                                  </span>
                                )}
                                <div
                                  className="book-cover-frame"
                                  style={{ background: book.coverColor || shelf.color || '#1E4D3B' }}
                                >
                                  {book.coverUrl ? (
                                    <img
                                      src={book.coverUrl}
                                      alt={book.title}
                                      className="book-cover-img"
                                    />
                                  ) : (
                                    <>
                                      <span className="cover-ornament">
                                        {book.deweyCode || '000'}
                                      </span>
                                      <div className="cover-title">{book.title}</div>
                                      <div className="cover-author">
                                        {book.author || book.categoryLabel}
                                      </div>
                                    </>
                                  )}
                                  {pct > 0 && (
                                    <div className="book-progress-track">
                                      <div
                                        className="book-progress-fill"
                                        style={{ width: `${pct}%` }}
                                      />
                                    </div>
                                  )}
                                </div>
                                <div className="book-caption">
                                  {book.title}
                                  {(book.volumeCount || 1) > 1 ? ` (${book.volumeCount} مج)` : ''}
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                      <div className="shelf-plank" />
                    </div>
                  );
                })}
              </div>
            );
          })}

          {booksByShelf.unassigned.length > 0 && (
            <div className="cabinet-block">
              <div className="cabinet-header">
                <h2 className="cabinet-name">كتب بانتظار التسكين</h2>
              </div>
              <div className="shelf-unit">
                <div className="shelf-books-row">
                  {booksByShelf.unassigned.map((book) => (
                    <button
                      key={book.id}
                      type="button"
                      className="book-cover-btn"
                      onClick={() => onSelectBook(book)}
                    >
                      <div
                        className="book-cover-frame"
                        style={{ background: book.coverColor || '#5B6257' }}
                      >
                        <span className="cover-ornament">{book.deweyCode || '—'}</span>
                        <div className="cover-title">{book.title}</div>
                        <div className="cover-author">{book.author}</div>
                      </div>
                      <div className="book-caption">{book.title}</div>
                    </button>
                  ))}
                </div>
                <div className="shelf-plank" />
              </div>
            </div>
          )}

          {filteredBooks.length === 0 && (searchQuery.trim() || filter !== 'all') && (
            <div className="card" style={{ textAlign: 'center', padding: 36 }}>
              <p style={{ color: 'var(--ink-secondary)', margin: 0 }}>
                لا توجد كتب تطابق التصفية أو البحث الحالي.
              </p>
            </div>
          )}
        </>
      )}

      {/* Auto-Reorganize Confirmation Modal */}
      {reorgPlan && (
        <div className="overlay" role="dialog" aria-modal="true">
          <div className="modal" style={{ maxWidth: 560 }}>
            <div className="modal-header">
              <h3 className="modal-title">مراجعة إعادة التصنيف الآلي</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setReorgPlan(null)}
                aria-label="إغلاق"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              {reorgPlan.length === 0 ? (
                <p style={{ margin: 0, color: 'var(--ink-secondary)' }}>
                  ممتاز! جميع كتبك المصنّفة آلياً موجودة حالياً في أنسب رف لها، والكتب المثبّتة يدوياً لم تُمسّ.
                </p>
              ) : (
                <>
                  <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                    سيتم نقل <strong>{reorgPlan.length}</strong> كتاب إلى رفوفها الأنسب حسب التصنيف الحالي. الكتب المثبّتة يدوياً ({lockedCount}) ستبقى في أماكنها تماماً.
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 300, overflowY: 'auto' }}>
                    {reorgPlan.map((m) => (
                      <div
                        key={m.bookId}
                        style={{
                          padding: 10,
                          borderRadius: 8,
                          background: 'var(--bg-subtle)',
                          border: '1px solid var(--border-hairline)',
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                          {m.bookTitle}
                        </div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)', marginTop: 3 }}>
                          {m.fromShelfName} ← <strong>{m.toShelfName}</strong>
                        </div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--accent-primary)', marginTop: 2 }}>
                          {m.reason}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setReorgPlan(null)}
              >
                إغلاق
              </button>
              {reorgPlan.length > 0 && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleConfirmReorg}
                  disabled={applying}
                >
                  {applying ? 'جارٍ التنظيم...' : 'تطبيق النقل الآلي'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
