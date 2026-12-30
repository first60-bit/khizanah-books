import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyBook,
  computeAutoReorganizePlan,
  findDuplicateBooks,
  getShelfNeighbors,
  getShelfUsedVolumes,
  normalizeArabic,
} from '../.test-dist/engine/classifier.js';
import {
  createArabicStarterShelves,
  createShariaPresetShelves,
} from '../.test-dist/data/deweyCatalog.js';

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
    editor: partial.editor || '',
    publisher: partial.publisher || '',
    edition: partial.edition || '',
    volumeCount: partial.volumeCount || 1,
    publishedYear: 0,
    pageCount: 200,
    currentPage: 0,
    isbn: partial.isbn || '',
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
    positionInShelf: partial.positionInShelf ?? 1,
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

test('passes all four Sharia library offline benchmarks without AI', () => {
  const shelves = makeShelves();

  // 1) كشاف القناع عن الإقناع للبهوتي -> fiqh, 215, رف الفقه وأصوله والتزكية
  const kashshaf = classifyBook({
    title: 'كشاف القناع عن الإقناع',
    author: 'منصور بن يونس البهوتي',
    mode: 'auto',
    shelves,
    books: [],
    rules: [],
  });
  assert.equal(kashshaf.categoryKey, 'fiqh');
  assert.equal(kashshaf.deweyCode, '215');
  assert.match(kashshaf.shelfName, /الفقه/);
  assert.ok(kashshaf.confidence >= 90);

  // 2) رياض الصالحين للنووي -> hadith, 213, رف التفسير والحديث والعقيدة
  const riyad = classifyBook({
    title: 'رياض الصالحين',
    author: 'النووي',
    mode: 'auto',
    shelves,
    books: [],
    rules: [],
  });
  assert.equal(riyad.categoryKey, 'hadith');
  assert.equal(riyad.deweyCode, '213');
  assert.match(riyad.shelfName, /الحديث/);

  // 3a) شرح ابن عقيل على ألفية ابن مالك (empty author) -> language, 415
  const ibnAqilNoAuthor = classifyBook({
    title: 'شرح ابن عقيل على ألفية ابن مالك',
    author: '',
    mode: 'auto',
    shelves,
    books: [],
    rules: [],
  });
  assert.equal(ibnAqilNoAuthor.categoryKey, 'language');
  assert.equal(ibnAqilNoAuthor.deweyCode, '415');
  assert.match(ibnAqilNoAuthor.shelfName, /اللغة/);

  // 3b) شرح ابن عقيل على ألفية ابن مالك (with author) -> language, 415
  const ibnAqilWithAuthor = classifyBook({
    title: 'شرح ابن عقيل على ألفية ابن مالك',
    author: 'ابن عقيل',
    mode: 'auto',
    shelves,
    books: [],
    rules: [],
  });
  assert.equal(ibnAqilWithAuthor.categoryKey, 'language');
  assert.equal(ibnAqilWithAuthor.deweyCode, '415');
  assert.match(ibnAqilWithAuthor.shelfName, /اللغة/);

  // 4) المغني لابن قدامة بديوي 215 صريحاً -> fiqh, 215, رف الفقه وأصوله والتزكية
  const mughni = classifyBook({
    title: 'المغني',
    author: 'ابن قدامة',
    deweyOverride: '215',
    mode: 'dewey',
    shelves,
    books: [],
    rules: [],
  });
  assert.equal(mughni.categoryKey, 'fiqh');
  assert.equal(mughni.deweyCode, '215');
  assert.match(mughni.shelfName, /الفقه/);
});

test('Sharia detailed preset routes each Sharia discipline to its dedicated shelf', () => {
  const shariaShelves = createShariaPresetShelves('test-user', NOW).map((s, idx) => ({
    ...s,
    id: `sharia-${s.categoryKey}-${idx + 1}`,
  }));
  assert.equal(shariaShelves.length, 7);

  const tafsir = classifyBook({
    title: 'تفسير القرآن العظيم',
    author: 'مؤلف غير معروف',
    mode: 'auto',
    shelves: shariaShelves,
    books: [],
    rules: [],
  });
  assert.equal(tafsir.categoryKey, 'quran_tafsir');
  assert.match(tafsir.shelfName, /التفسير/);

  const fiqh = classifyBook({
    title: 'المغني',
    author: 'ابن قدامة',
    mode: 'auto',
    shelves: shariaShelves,
    books: [],
    rules: [],
  });
  assert.equal(fiqh.categoryKey, 'fiqh');
  assert.match(fiqh.shelfName, /الفقه/);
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
  assert.equal(ibnTaymiyyah.categoryKey, 'aqeedah');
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
  assert.equal(tafsir.categoryKey, 'quran_tafsir');
  assert.equal(tafsir.deweyCode, '212');

  const hadith = classifyBook({
    title: 'شرح صحيح الحديث النبوي',
    author: 'باحث غير مدرج',
    mode: 'auto',
    shelves,
    books: [],
    rules: [],
  });
  assert.equal(hadith.categoryKey, 'hadith');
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

test('caps confidence <= 68% for a single keyword match and avoids substring false hits', () => {
  const shelves = makeShelves();

  const singleHit = classifyBook({
    title: 'يوميات مال عابر',
    author: 'مؤلف غير معروف',
    mode: 'auto',
    shelves,
    books: [],
    rules: [],
  });
  assert.equal(singleHit.categoryKey, 'social');
  assert.ok(singleHit.confidence <= 68, `Expected <= 68%, got ${singleHit.confidence}%`);

  const falseSubstring = classifyBook({
    title: 'سيرة ابن مالك ومكانته',
    author: 'باحث غير معروف',
    mode: 'auto',
    shelves,
    books: [],
    rules: [],
  });
  assert.notEqual(falseSubstring.categoryKey, 'social');
});

test('respects custom PlacementRule priority and classifies general/000 books', () => {
  const shelves = makeShelves();
  const fiqhShelf = shelves.find((s) => s.categoryKey === 'fiqh');
  const customShelf = shelves[shelves.length - 1];
  assert.ok(fiqhShelf);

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
        targetShelfId: fiqhShelf.id,
        createdAt: NOW,
      },
    ],
  });
  assert.equal(byAuthor.shelfId, fiqhShelf.id);
  assert.equal(byAuthor.categoryKey, 'fiqh');
  assert.notEqual(byAuthor.deweyCode, '000');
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

test('tracks capacity by volume count and automatically overflows to an alternative shelf', () => {
  const shelves = makeShelves({
    technology: { capacity: 5 },
  });
  const techShelf = shelves.find((s) => s.categoryKey === 'technology');
  assert.ok(techShelf);

  const existingBook = makeBook({
    id: 'existing-tech-1',
    title: 'موسوعة برمجة',
    shelfId: techShelf.id,
    categoryKey: 'technology',
    deweyCode: '004',
    volumeCount: 2,
  });

  assert.equal(getShelfUsedVolumes(techShelf.id, [existingBook]), 2);

  // Incoming 6 volumes exceed remaining 3 volumes on a 5-volume shelf -> auto overflow
  const suggestion = classifyBook({
    title: 'برمجة النظم الحديثة',
    author: 'مؤلف تقني',
    volumeCount: 6,
    mode: 'auto',
    shelves,
    books: [existingBook],
    rules: [],
  });

  assert.equal(suggestion.isShelfFull, true);
  assert.equal(suggestion.overflowedFromShelfId, techShelf.id);
  assert.notEqual(suggestion.shelfId, techShelf.id);
  assert.ok(suggestion.alternativeShelfId);
});

test('computes neighbor titles and non-duplicating positionInShelf after deletion', () => {
  const shelves = makeShelves();
  const fiqhShelf = shelves.find((s) => s.categoryKey === 'fiqh');
  assert.ok(fiqhShelf);

  // Suppose book #1 was deleted, leaving positions 2 and 5
  const b1 = makeBook({
    id: 'f1',
    title: 'ألف',
    shelfId: fiqhShelf.id,
    categoryKey: 'fiqh',
    deweyCode: '215',
    positionInShelf: 2,
  });
  const b2 = makeBook({
    id: 'f2',
    title: 'ياء',
    shelfId: fiqhShelf.id,
    categoryKey: 'fiqh',
    deweyCode: '216',
    positionInShelf: 5,
  });

  const neighbors = getShelfNeighbors(fiqhShelf.id, '215.5', 'باء', [b1, b2]);
  assert.equal(neighbors.prevBookTitle, 'ألف');
  assert.equal(neighbors.nextBookTitle, 'ياء');
  assert.equal(neighbors.nextPosition, 6);
});

test('detects duplicate books by ISBN or normalized title + author', () => {
  const existing = [
    makeBook({
      id: 'd1',
      title: 'كشاف القناع عن الإقناع',
      author: 'منصور بن يونس البهوتي',
      isbn: '978-977-00-0001-2',
    }),
  ];

  const byIsbn = findDuplicateBooks(
    { title: 'عنوان مختلف', author: 'مؤلف آخر', isbn: '9789770000012' },
    existing
  );
  assert.equal(byIsbn.length, 1);

  const byTitleAuthor = findDuplicateBooks(
    { title: 'كشاف القناع عن الاقناع', author: 'البهوتي', isbn: '' },
    existing
  );
  assert.equal(byTitleAuthor.length, 1);

  const excluded = findDuplicateBooks(
    { title: 'كشاف القناع عن الإقناع', author: 'البهوتي' },
    existing,
    'd1'
  );
  assert.equal(excluded.length, 0);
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
