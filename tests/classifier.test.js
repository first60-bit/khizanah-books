import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyBook,
  computeAutoReorganizePlan,
  normalizeArabic,
} from '../.test-dist/engine/classifier.js';
import { createArabicStarterShelves } from '../.test-dist/data/deweyCatalog.js';

const NOW = 1735520000000;

function makeShelves(overrides = {}) {
  return createArabicStarterShelves('test-user', NOW).map((shelf, idx) => ({
    ...shelf,
    id: `shelf-${shelf.categoryKey}-${idx + 1}`,
    ...(overrides[shelf.categoryKey] || {}),
  }));
}

function makeBook(partial) {
  return {
    id: partial.id || 'book-1',
    ownerId: 'test-user',
    title: partial.title || 'كتاب تجريبي',
    author: partial.author || '',
    publisher: '',
    publishedYear: 0,
    pageCount: 200,
    currentPage: 0,
    isbn: '',
    description: partial.description || '',
    coverUrl: '',
    coverColor: '#1E4D3B',
    categoryKey: partial.categoryKey || 'general',
    categoryLabel: '',
    deweyCode: partial.deweyCode || '000',
    classificationMode: partial.classificationMode || 'auto',
    classificationReason: '',
    classificationConfidence: 50,
    shelfId: partial.shelfId || '',
    locationNote: '',
    positionInShelf: 1,
    placementLocked: Boolean(partial.placementLocked),
    readingStatus: partial.readingStatus || 'want_to_read',
    rating: 0,
    tags: partial.tags || [],
    loanedTo: '',
    loanDate: '',
    wishlistStore: '',
    wishlistPrice: 0,
    wishlistUrl: '',
    notes: '',
    createdAt: NOW,
    updatedAt: NOW,
  };
}

test('normalizeArabic removes tashkeel/tatweel and unifies Arabic letters', () => {
  assert.equal(normalizeArabic('أَخْبَارُ العَرَبِيَّةِ — التَّارِيخُ!'), 'اخبار العربيه التاريخ');
  assert.equal(normalizeArabic('إلى مُستَقْبَلٍ آمنٍ'), 'الي مستقبل امن');
});

test('classifies known Arabic and English authors accurately', () => {
  const shelves = makeShelves();

  const ibnTaymiyyah = classifyBook({
    title: 'العقيدة الواسطية',
    author: 'ابن تيمية',
    mode: 'auto',
    shelves,
    books: [],
    rules: [],
  });
  assert.equal(ibnTaymiyyah.categoryKey, 'islamic');
  assert.equal(ibnTaymiyyah.deweyCode, '214');
  assert.ok(ibnTaymiyyah.shelfId);

  const jamesClear = classifyBook({
    title: 'العادات الذرية',
    author: 'جيمس كلير',
    mode: 'auto',
    shelves,
    books: [],
    rules: [],
  });
  assert.equal(jamesClear.categoryKey, 'self_dev');
  assert.equal(jamesClear.deweyCode, '158');

  const ibnKhaldun = classifyBook({
    title: 'المقدمة',
    author: 'ابن خلدون',
    mode: 'auto',
    shelves,
    books: [],
    rules: [],
  });
  assert.equal(ibnKhaldun.categoryKey, 'history');
  assert.equal(ibnKhaldun.deweyCode, '900');

  const robertMartin = classifyBook({
    title: 'Clean Code',
    author: 'Robert Martin',
    mode: 'auto',
    shelves,
    books: [],
    rules: [],
  });
  assert.equal(robertMartin.categoryKey, 'technology');
  assert.equal(robertMartin.deweyCode, '004');
});

test('infers Arabic keywords and Dewey subcodes when author is unknown', () => {
  const shelves = makeShelves();

  const tafsir = classifyBook({
    title: 'تفسير القرآن العظيم المختصر',
    author: 'مؤلف معاصر',
    mode: 'auto',
    shelves,
    books: [],
    rules: [],
  });
  assert.equal(tafsir.categoryKey, 'islamic');
  assert.equal(tafsir.deweyCode, '212');

  const hadith = classifyBook({
    title: 'شرح صحيح الحديث النبوي',
    author: 'باحث غير مدرج',
    mode: 'auto',
    shelves,
    books: [],
    rules: [],
  });
  assert.equal(hadith.categoryKey, 'islamic');
  assert.equal(hadith.deweyCode, '213');

  const novel = classifyBook({
    title: 'رواية المدينة البعيدة',
    author: 'كاتب جديد',
    mode: 'auto',
    shelves,
    books: [],
    rules: [],
  });
  assert.equal(novel.categoryKey, 'literature');
  assert.equal(novel.deweyCode, '813');

  const coding = classifyBook({
    title: 'مدخل إلى برمجة الخوارزميات',
    author: 'مهندس برمجيات',
    mode: 'auto',
    shelves,
    books: [],
    rules: [],
  });
  assert.equal(coding.categoryKey, 'technology');
  assert.equal(coding.deweyCode, '004');
});

test('respects custom PlacementRule priority across author, keyword, category, and dewey_prefix', () => {
  const shelves = makeShelves();
  const customShelf = shelves[shelves.length - 1];

  const byAuthor = classifyBook({
    title: 'كتاب عشوائي',
    author: 'د. أحمد السالم',
    mode: 'auto',
    shelves,
    books: [],
    rules: [
      {
        id: 'r1',
        ownerId: 'test-user',
        matchType: 'author',
        matchValue: 'أحمد السالم',
        targetShelfId: customShelf.id,
        createdAt: NOW,
      },
    ],
  });
  assert.equal(byAuthor.shelfId, customShelf.id);
  assert.equal(byAuthor.confidence, 98);

  const byKeyword = classifyBook({
    title: 'سلسلة الرحلات الخاصة',
    author: 'كاتب',
    mode: 'auto',
    shelves,
    books: [],
    rules: [
      {
        id: 'r2',
        ownerId: 'test-user',
        matchType: 'keyword',
        matchValue: 'الرحلات الخاصة',
        targetShelfId: customShelf.id,
        createdAt: NOW,
      },
    ],
  });
  assert.equal(byKeyword.shelfId, customShelf.id);
  assert.equal(byKeyword.confidence, 98);

  const byCategory = classifyBook({
    title: 'رواية شتاء طويل',
    author: 'كاتب',
    mode: 'auto',
    shelves,
    books: [],
    rules: [
      {
        id: 'r3',
        ownerId: 'test-user',
        matchType: 'category',
        matchValue: 'literature',
        targetShelfId: customShelf.id,
        createdAt: NOW,
      },
    ],
  });
  assert.equal(byCategory.shelfId, customShelf.id);
  assert.equal(byCategory.confidence, 98);

  const byPrefix = classifyBook({
    title: 'كتاب بلا مؤلف معروف',
    author: '',
    deweyOverride: '415',
    mode: 'dewey',
    shelves,
    books: [],
    rules: [
      {
        id: 'r4',
        ownerId: 'test-user',
        matchType: 'dewey_prefix',
        matchValue: '41',
        targetShelfId: customShelf.id,
        createdAt: NOW,
      },
    ],
  });
  assert.equal(byPrefix.shelfId, customShelf.id);
  assert.equal(byPrefix.confidence, 98);
});

test('explicit deweyOverride supersedes keyword classification', () => {
  const shelves = makeShelves();
  const result = classifyBook({
    title: 'تاريخ البرمجة والرواية',
    author: 'مؤلف مجهول',
    deweyOverride: '415',
    mode: 'dewey',
    shelves,
    books: [],
    rules: [],
  });
  assert.equal(result.categoryKey, 'language');
  assert.equal(result.deweyCode, '415');
  assert.equal(result.confidence, 96);
});

test('detects full primary shelf and suggests an alternative shelf', () => {
  const shelves = makeShelves({
    technology: { capacity: 1 },
  });
  const techShelf = shelves.find((s) => s.categoryKey === 'technology');
  assert.ok(techShelf);

  const existingBook = makeBook({
    id: 'existing-tech-1',
    title: 'كتاب برمجة سابق',
    shelfId: techShelf.id,
    categoryKey: 'technology',
    deweyCode: '004',
  });

  const suggestion = classifyBook({
    title: 'برمجة النظم الحديثة',
    author: 'مؤلف تقني',
    mode: 'auto',
    shelves,
    books: [existingBook],
    rules: [],
  });

  assert.equal(suggestion.shelfId, techShelf.id);
  assert.equal(suggestion.isShelfFull, true);
  assert.ok(suggestion.alternativeShelfId);
  assert.notEqual(suggestion.alternativeShelfId, techShelf.id);
});

test('computeAutoReorganizePlan moves unlocked misplaced books and never moves locked or wishlist books', () => {
  const shelves = makeShelves();
  const techShelf = shelves.find((s) => s.categoryKey === 'technology');
  const historyShelf = shelves.find((s) => s.categoryKey === 'history');
  assert.ok(techShelf && historyShelf);

  const unlockedMisplaced = makeBook({
    id: 'b-move',
    title: 'Clean Code',
    author: 'Robert Martin',
    shelfId: historyShelf.id,
    placementLocked: false,
    readingStatus: 'want_to_read',
  });

  const lockedMisplaced = makeBook({
    id: 'b-locked',
    title: 'Clean Architecture',
    author: 'Robert Martin',
    shelfId: historyShelf.id,
    placementLocked: true,
    readingStatus: 'reading',
  });

  const wishlistBook = makeBook({
    id: 'b-wish',
    title: 'Refactoring',
    author: 'Robert Martin',
    shelfId: historyShelf.id,
    placementLocked: false,
    readingStatus: 'wishlist',
  });

  const moves = computeAutoReorganizePlan(
    [unlockedMisplaced, lockedMisplaced, wishlistBook],
    shelves,
    [],
    'auto'
  );

  assert.equal(moves.length, 1);
  assert.equal(moves[0].bookId, 'b-move');
  assert.equal(moves[0].toShelfId, techShelf.id);
});
