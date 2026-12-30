import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildLibraryCsvString,
  parseImportedLibraryText,
} from '../.test-dist/utils/storageExport.js';

const NOW = 1735520000000;

test('CSV export and import round-trip preserves all tabular fields without colliding page columns', () => {
  const shelves = [
    {
      id: 'shelf-fiqh-1',
      ownerId: 'u1',
      name: 'رف الفقه وأصوله والتزكية',
      shelfType: 'physical',
      room: 'المكتبة',
      cabinetName: 'الخزانة الشرقية',
      shelfNumber: 2,
      categoryKey: 'fiqh',
      deweyStart: 215,
      deweyEnd: 299,
      capacity: 40,
      color: '#1E4D3B',
      keywords: ['فقه'],
      sortOrder: 2,
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];

  const books = [
    {
      id: 'book-1',
      ownerId: 'u1',
      title: 'كشاف القناع عن الإقناع',
      author: 'منصور بن يونس البهوتي',
      editor: 'هلال مصيلحي مصطفى هلال',
      publisher: 'دار الكتب العلمية',
      edition: 'الثانية المحققة',
      volumeCount: 6,
      publishedYear: 1999,
      pageCount: 3200,
      currentPage: 412,
      isbn: '9789770000012',
      description: '',
      coverUrl: '',
      coverColor: '#1E4D3B',
      categoryKey: 'fiqh',
      categoryLabel: 'الفقه وأصوله',
      deweyCode: '215',
      classificationMode: 'auto',
      classificationReason: '',
      classificationConfidence: 95,
      shelfId: 'shelf-fiqh-1',
      locationNote: 'الصف السفلي يميناً',
      positionInShelf: 3,
      placementLocked: true,
      readingStatus: 'reading',
      rating: 5,
      tags: ['فقه حنبلي', 'مرجع'],
      loanedTo: 'أحمد العلي',
      loanDate: '2026-12-01',
      wishlistStore: '',
      wishlistPrice: 0,
      wishlistUrl: '',
      notes: '',
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];

  const csv = buildLibraryCsvString(books, shelves);
  assert.ok(csv.startsWith('\uFEFF'), 'CSV should start with UTF-8 BOM');

  const parsed = parseImportedLibraryText(csv, 'khizanah-library.csv');
  assert.equal(parsed.format, 'csv');
  assert.equal(parsed.books.length, 1);

  const row = parsed.books[0];
  assert.equal(row.title, 'كشاف القناع عن الإقناع');
  assert.equal(row.author, 'منصور بن يونس البهوتي');
  assert.equal(row.editor, 'هلال مصيلحي مصطفى هلال');
  assert.equal(row.edition, 'الثانية المحققة');
  assert.equal(row.volumeCount, 6);
  assert.equal(row.categoryKey, 'fiqh');
  assert.equal(row.categoryLabel, 'الفقه وأصوله');
  assert.equal(row.deweyCode, '215');
  assert.equal(row.cabinetName, 'الخزانة الشرقية');
  assert.equal(row.shelfName, 'رف الفقه وأصوله والتزكية');
  assert.equal(row.readingStatus, 'reading');
  assert.equal(row.currentPage, 412);
  assert.equal(row.pageCount, 3200);
  assert.equal(row.rating, 5);
  assert.equal(row.placementLocked, true);
  assert.equal(row.loanedTo, 'أحمد العلي');
  assert.equal(row.isbn, '9789770000012');
  assert.equal(row.publisher, 'دار الكتب العلمية');
  assert.equal(row.publishedYear, 1999);
  assert.deepEqual(row.tags, ['فقه حنبلي', 'مرجع']);
  assert.equal(row.locationNote, 'الصف السفلي يميناً');
});
