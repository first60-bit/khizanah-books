import React, { useState } from 'react';
import { Layers, Plus, Sparkles, Trash2 } from 'lucide-react';
import {
  BOOK_COVER_PALETTE,
  CATEGORY_CATALOG,
} from '../data/deweyCatalog';
import { getShelfUsedVolumes } from '../engine/classifier';
import type { Book, MatchType, PlacementRule, Shelf, ShelfType } from '../types';

interface LibraryMapManagerProps {
  shelves: Shelf[];
  books: Book[];
  rules: PlacementRule[];
  onAddShelf: (shelf: Omit<Shelf, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onDeleteShelf: (shelfId: string) => Promise<void>;
  onApplyPreset: (preset: 'arabic' | 'sharia' | 'dewey') => Promise<void>;
  onAddRule: (rule: Omit<PlacementRule, 'id' | 'ownerId' | 'createdAt'>) => Promise<void>;
  onDeleteRule: (ruleId: string) => Promise<void>;
}

const MATCH_TYPE_LABELS: Record<MatchType, string> = {
  author: 'اسم المؤلف',
  keyword: 'كلمة مفتاحية',
  category: 'تصنيف موضوعي',
  dewey_prefix: 'بداية رمز ديوي',
};

export const LibraryMapManager: React.FC<LibraryMapManagerProps> = ({
  shelves,
  books,
  rules,
  onAddShelf,
  onDeleteShelf,
  onApplyPreset,
  onAddRule,
  onDeleteRule,
}) => {
  const [name, setName] = useState('');
  const [shelfType, setShelfType] = useState<ShelfType>('physical');
  const [room, setRoom] = useState('المكتب');
  const [cabinetName, setCabinetName] = useState('الخزانة 1');
  const [categoryKey, setCategoryKey] = useState('islamic');
  const [deweyStart, setDeweyStart] = useState('0');
  const [deweyEnd, setDeweyEnd] = useState('999');
  const [capacity, setCapacity] = useState('25');
  const [keywordsText, setKeywordsText] = useState('');
  const [color, setColor] = useState(BOOK_COVER_PALETTE[0]);

  const [matchType, setMatchType] = useState<MatchType>('author');
  const [matchValue, setMatchValue] = useState('');
  const [targetShelfId, setTargetShelfId] = useState(shelves[0]?.id || '');

  const handleCreateShelf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onAddShelf({
      name: name.trim().slice(0, 120),
      shelfType,
      room: room.trim().slice(0, 80),
      cabinetName: cabinetName.trim().slice(0, 80),
      shelfNumber: shelves.length + 1,
      categoryKey,
      deweyStart: Math.max(0, Math.min(999, Number(deweyStart) || 0)),
      deweyEnd: Math.max(0, Math.min(999, Number(deweyEnd) || 999)),
      capacity: Math.max(1, Math.min(500, Number(capacity) || 25)),
      color,
      keywords: keywordsText
        .split(/[،,]/)
        .map((k) => k.trim())
        .filter(Boolean)
        .slice(0, 30),
      sortOrder: shelves.length + 1,
    });
    setName('');
    setKeywordsText('');
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveTarget = targetShelfId || shelves[0]?.id;
    if (!matchValue.trim() || !effectiveTarget) return;
    await onAddRule({
      matchType,
      matchValue: matchValue.trim().slice(0, 120),
      targetShelfId: effectiveTarget,
    });
    setMatchValue('');
  };

  const shelfMap = new Map(shelves.map((s) => [s.id, s]));

  return (
    <section aria-label="خريطة الرفوف وقواعد التسكين">
      <div className="page-hero">
        <div>
          <h1 className="page-title">خريطة الرفوف وقواعد التسكين</h1>
          <p className="page-subtitle">
            عرّف خزائنك الفعلية أو رفوفك الرقمية مرة واحدة، وسيقوم خِزَانة بإسكان كل كتاب جديد في محله آلياً.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void onApplyPreset('arabic')}
          >
            إضافة قالب المكتبة العربية
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void onApplyPreset('sharia')}
          >
            إضافة قالب المكتبة الشرعية المفصّل
          </button>
          <button
            type="button"
            className="btn btn-brass btn-sm"
            onClick={() => void onApplyPreset('dewey')}
          >
            إضافة رفوف ديوي (000–900)
          </button>
        </div>
      </div>

      <div className="section-grid">
        {/* Create Shelf Form */}
        <div className="card">
          <h2 className="card-title">
            <Layers size={18} />
            إضافة رف جديد
          </h2>
          <p className="card-desc">
            اختر ما إذا كان الرف موقعاً فعلياً داخل خزانة أو قسماً رقمياً حسب الموضوع.
          </p>

          <form onSubmit={handleCreateShelf} className="form-grid">
            <div className="form-field full">
              <label className="form-label">اسم الرف *</label>
              <input
                className="input"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: رف 2 — التاريخ والأندلس"
              />
            </div>

            <div className="form-field">
              <label className="form-label">نوع المكان</label>
              <select
                className="select"
                value={shelfType}
                onChange={(e) => setShelfType(e.target.value as ShelfType)}
              >
                <option value="physical">رف فعلي داخل خزانة</option>
                <option value="virtual">رف رقمي / قائمة</option>
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">الغرفة / الموقع</label>
              <input
                className="input"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                placeholder="المكتب"
              />
            </div>

            <div className="form-field">
              <label className="form-label">اسم الخزانة / المجموعة</label>
              <input
                className="input"
                value={cabinetName}
                onChange={(e) => setCabinetName(e.target.value)}
                placeholder="الخزانة 1"
              />
            </div>

            <div className="form-field">
              <label className="form-label">التصنيف الرئيسي</label>
              <select
                className="select"
                value={categoryKey}
                onChange={(e) => {
                  const key = e.target.value;
                  setCategoryKey(key);
                  const cat = CATEGORY_CATALOG.find((c) => c.key === key);
                  if (cat) {
                    setDeweyStart(String(cat.deweyRange[0]));
                    setDeweyEnd(String(cat.deweyRange[1]));
                    setColor(cat.color);
                  }
                }}
              >
                {CATEGORY_CATALOG.map((c) => (
                  <option key={c.key} value={c.key}>{c.label}</option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">نطاق ديوي (من – إلى)</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  className="input mono"
                  type="number"
                  min={0}
                  max={999}
                  value={deweyStart}
                  onChange={(e) => setDeweyStart(e.target.value)}
                />
                <input
                  className="input mono"
                  type="number"
                  min={0}
                  max={999}
                  value={deweyEnd}
                  onChange={(e) => setDeweyEnd(e.target.value)}
                />
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">السعة التقريبية (مجلد)</label>
              <input
                className="input"
                type="number"
                min={1}
                max={500}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
              />
            </div>

            <div className="form-field full">
              <label className="form-label">كلمات مفتاحية للتوجيه الآلي (بفاصلة)</label>
              <input
                className="input"
                value={keywordsText}
                onChange={(e) => setKeywordsText(e.target.value)}
                placeholder="تاريخ، أندلس، سير، تراجم"
              />
            </div>

            <div className="form-field full">
              <label className="form-label">لون الرف</label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {BOOK_COVER_PALETTE.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setColor(hex)}
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: '50%',
                      background: hex,
                      border: color === hex ? '3px solid var(--ink-primary)' : '1px solid var(--border-hairline)',
                    }}
                    aria-label={`لون ${hex}`}
                  />
                ))}
              </div>
            </div>

            <div className="form-field full">
              <button type="submit" className="btn btn-primary">
                <Plus size={16} />
                إضافة الرف
              </button>
            </div>
          </form>
        </div>

        {/* Placement Rules */}
        <div className="card">
          <h2 className="card-title">
            <Sparkles size={18} />
            قواعد التسكين الآلي المخصّصة
          </h2>
          <p className="card-desc">
            لها الأولوية القصوى فوق التصنيف العام: وجّه كتب مؤلف معيّن أو كلمة محددة لرف بعينه دائماً.
          </p>

          <form onSubmit={handleCreateRule} className="form-grid" style={{ marginBottom: 16 }}>
            <div className="form-field">
              <label className="form-label">نوع المطابقة</label>
              <select
                className="select"
                value={matchType}
                onChange={(e) => setMatchType(e.target.value as MatchType)}
              >
                <option value="author">اسم المؤلف</option>
                <option value="keyword">كلمة مفتاحية</option>
                <option value="category">تصنيف موضوعي</option>
                <option value="dewey_prefix">بداية رمز ديوي</option>
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">القيمة</label>
              {matchType === 'category' ? (
                <select
                  className="select"
                  value={matchValue}
                  onChange={(e) => setMatchValue(e.target.value)}
                >
                  <option value="">اختر تصنيفاً...</option>
                  {CATEGORY_CATALOG.map((c) => (
                    <option key={c.key} value={c.key}>{c.label}</option>
                  ))}
                </select>
              ) : (
                <input
                  className="input"
                  value={matchValue}
                  onChange={(e) => setMatchValue(e.target.value)}
                  placeholder={matchType === 'author' ? 'مثال: ابن القيم' : matchType === 'dewey_prefix' ? 'مثال: 21' : 'مثال: استثمار'}
                />
              )}
            </div>

            <div className="form-field full">
              <label className="form-label">يُوضع تلقائياً في الرف</label>
              <select
                className="select"
                value={targetShelfId || shelves[0]?.id || ''}
                onChange={(e) => setTargetShelfId(e.target.value)}
              >
                {shelves.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.cabinetName ? `${s.cabinetName} ← ` : ''}{s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field full">
              <button type="submit" className="btn btn-secondary">
                <Plus size={15} />
                حفظ القاعدة
              </button>
            </div>
          </form>

          {rules.length === 0 ? (
            <p style={{ fontSize: '0.85rem', color: 'var(--ink-muted)', margin: 0 }}>
              لم تضف قواعد مخصّصة بعد. يمكنك أيضاً تفعيل «تذكّر هذا المكان للمؤلف» عند إضافة أي كتاب.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {rules.map((r) => (
                <div
                  key={r.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: 10,
                    borderRadius: 8,
                    background: 'var(--bg-subtle)',
                  }}
                >
                  <div style={{ fontSize: '0.86rem' }}>
                    <strong>{MATCH_TYPE_LABELS[r.matchType]}:</strong> {r.matchValue} ←{' '}
                    <span style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>
                      {shelfMap.get(r.targetShelfId)?.name || 'رف محذوف'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void onDeleteRule(r.id)}
                    aria-label="حذف القاعدة"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Existing Shelves List */}
      <div className="card" style={{ marginTop: 20 }}>
        <h2 className="card-title">الرفوف الحالية ({shelves.length})</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
          {shelves.map((s) => {
            const count = books.filter(
              (b) => b.shelfId === s.id && b.readingStatus !== 'wishlist'
            ).length;
            const usedVolumes = getShelfUsedVolumes(s.id, books);
            return (
              <div
                key={s.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'var(--bg-subtle)',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="shelf-dot" style={{ background: s.color }} />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{s.name}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
                      {s.cabinetName} • {s.room} • ديوي {String(s.deweyStart).padStart(3, '0')}–
                      {String(s.deweyEnd).padStart(3, '0')} • {count} كتاب ({usedVolumes}/{s.capacity} مجلد)
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => {
                    if (window.confirm(`حذف «${s.name}»؟ ستُنقل الكتب الموجودة فيه إلى رف آخر تلقائياً.`)) {
                      void onDeleteShelf(s.id);
                    }
                  }}
                >
                  <Trash2 size={14} />
                  حذف
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
