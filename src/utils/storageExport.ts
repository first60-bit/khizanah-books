import type { Book, LibraryBackupPayload, ReadingStatus, Shelf } from '../types';

export interface SaveFilePickerWindow extends Window {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: Array<{
      description?: string;
      accept: Record<string, string[]>;
    }>;
  }) => Promise<FileSystemFileHandle>;
}

export function supportsFileSystemAccess(): boolean {
  return typeof (window as SaveFilePickerWindow).showSaveFilePicker === 'function';
}

export async function chooseLocalSaveFile(): Promise<{
  handle: FileSystemFileHandle | null;
  label: string;
  supported: boolean;
}> {
  const win = window as SaveFilePickerWindow;
  if (!win.showSaveFilePicker) {
    return { handle: null, label: '', supported: false };
  }

  try {
    const handle = await win.showSaveFilePicker({
      suggestedName: 'khizanah-library-backup.json',
      types: [
        {
          description: 'ملف مكتبة خِزَانة (JSON)',
          accept: { 'application/json': ['.json'] },
        },
      ],
    });
    return { handle, label: handle.name || 'khizanah-library-backup.json', supported: true };
  } catch {
    return { handle: null, label: '', supported: true };
  }
}

export async function writeBackupToHandle(
  handle: FileSystemFileHandle,
  payload: LibraryBackupPayload
): Promise<boolean> {
  try {
    const writable = await handle.createWritable();
    await writable.write(JSON.stringify(payload, null, 2));
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

export function downloadLibraryJson(payload: LibraryBackupPayload): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `khizanah-library-${dateStamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function escapeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const READING_STATUS_AR: Record<ReadingStatus, string> = {
  want_to_read: 'أريد قراءته',
  reading: 'أقرأه حالياً',
  finished: 'منتهي',
  paused: 'متوقف مؤقتاً',
  wishlist: 'قائمة الشراء',
};

function parseReadingStatus(raw: string): ReadingStatus {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'reading' || s.includes('اقرا') || s.includes('أقرأ')) return 'reading';
  if (s === 'finished' || s.includes('منته')) return 'finished';
  if (s === 'paused' || s.includes('متوقف')) return 'paused';
  if (s === 'wishlist' || s.includes('شراء') || s.includes('امني') || s.includes('أمني')) return 'wishlist';
  return 'want_to_read';
}

function parseBoolYesNo(raw: string): boolean {
  const s = String(raw || '').trim().toLowerCase();
  return s === 'نعم' || s === 'true' || s === '1' || s === 'yes';
}

export function buildLibraryCsvString(books: Book[], shelves: Shelf[]): string {
  const shelfMap = new Map(shelves.map((s) => [s.id, s]));
  const headers = [
    'العنوان',
    'المؤلف',
    'المحقق',
    'الطبعة',
    'عدد المجلدات',
    'التصنيف',
    'مفتاح القسم',
    'رمز ديوي',
    'الخزانة',
    'الرف',
    'حالة القراءة',
    'الصفحات المقروءة',
    'إجمالي الصفحات',
    'التقييم',
    'مثبّت يدوياً',
    'معار إلى',
    'ISBN',
    'الناشر',
    'سنة النشر',
    'الوسوم',
    'ملاحظة الموقع',
  ];

  const rows = books.map((b) => {
    const shelf = shelfMap.get(b.shelfId);
    return [
      b.title,
      b.author,
      b.editor || '',
      b.edition || '',
      Math.max(1, Math.round(b.volumeCount || 1)),
      b.categoryLabel,
      b.categoryKey,
      b.deweyCode,
      shelf?.cabinetName || '',
      shelf?.name || '',
      READING_STATUS_AR[b.readingStatus] || b.readingStatus,
      b.currentPage,
      b.pageCount,
      b.rating,
      b.placementLocked ? 'نعم' : 'لا',
      b.loanedTo,
      b.isbn,
      b.publisher,
      b.publishedYear || '',
      Array.isArray(b.tags) ? b.tags.join('، ') : '',
      b.locationNote,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  // Add UTF-8 BOM for proper Arabic display in Excel
  return '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

export function downloadLibraryCsv(books: Book[], shelves: Shelf[]): void {
  const csv = buildLibraryCsvString(books, shelves);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `khizanah-library-${dateStamp}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export interface ParsedImportBook extends Partial<Book> {
  shelfName?: string;
  cabinetName?: string;
}

export interface ParsedImportData {
  books: ParsedImportBook[];
  shelves: Array<Partial<Shelf>>;
  format: 'json' | 'csv';
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  out.push(current.trim());
  return out;
}

function findHeaderIndex(headers: string[], candidates: string[]): number {
  const normalizedCandidates = candidates.map((c) => c.toLowerCase().trim());
  // Exact match in candidate priority order first
  for (const cand of normalizedCandidates) {
    const exactIdx = headers.findIndex((h) => h === cand);
    if (exactIdx >= 0) return exactIdx;
  }
  // Substring match in candidate priority order second
  for (const cand of normalizedCandidates) {
    const subIdx = headers.findIndex((h) => h.includes(cand));
    if (subIdx >= 0) return subIdx;
  }
  return -1;
}

export function parseImportedLibraryText(raw: string, fileName = ''): ParsedImportData {
  const trimmed = String(raw || '').replace(/^\uFEFF/, '').trim();

  if (
    fileName.toLowerCase().endsWith('.json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[')
  ) {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      return { books: parsed, shelves: [], format: 'json' };
    }
    return {
      books: Array.isArray(parsed.books) ? parsed.books : [],
      shelves: Array.isArray(parsed.shelves) ? parsed.shelves : [],
      format: 'json',
    };
  }

  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return { books: [], shelves: [], format: 'csv' };
  }

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase().trim());

  const idxTitle = findHeaderIndex(headers, ['العنوان', 'اسم الكتاب', 'title']);
  const idxAuthor = findHeaderIndex(headers, ['المؤلف', 'author']);
  const idxEditor = findHeaderIndex(headers, ['المحقق', 'المترجم', 'editor']);
  const idxEdition = findHeaderIndex(headers, ['الطبعة', 'edition']);
  const idxVolumes = findHeaderIndex(headers, ['عدد المجلدات', 'المجلدات', 'volumes', 'volumecount']);
  const idxCatLabel = findHeaderIndex(headers, ['التصنيف', 'categorylabel', 'category']);
  const idxCatKey = findHeaderIndex(headers, ['مفتاح القسم', 'categorykey']);
  const idxDewey = findHeaderIndex(headers, ['رمز ديوي', 'ديوي', 'dewey']);
  const idxCabinet = findHeaderIndex(headers, ['الخزانة', 'cabinet']);
  const idxShelf = findHeaderIndex(headers, ['الرف', 'shelf']);
  const idxStatus = findHeaderIndex(headers, ['حالة القراءة', 'readingstatus', 'status']);
  const idxCurrentPage = findHeaderIndex(headers, ['الصفحات المقروءة', 'المقروءة', 'currentpage']);
  const idxPages = findHeaderIndex(headers, ['إجمالي الصفحات', 'عدد الصفحات', 'pagecount', 'pages']);
  const idxRating = findHeaderIndex(headers, ['التقييم', 'rating']);
  const idxLocked = findHeaderIndex(headers, ['مثبّت يدوياً', 'مثبت يدويا', 'placementlocked', 'locked']);
  const idxLoanedTo = findHeaderIndex(headers, ['معار إلى', 'معار الى', 'loanedto']);
  const idxIsbn = findHeaderIndex(headers, ['isbn', 'ردمك']);
  const idxPublisher = findHeaderIndex(headers, ['الناشر', 'publisher']);
  const idxYear = findHeaderIndex(headers, ['سنة النشر', 'السنة', 'سنة', 'year']);
  const idxTags = findHeaderIndex(headers, ['الوسوم', 'وسوم', 'tags']);
  const idxLocationNote = findHeaderIndex(headers, ['ملاحظة الموقع', 'locationnote']);

  const colAt = (cols: string[], idx: number) => (idx >= 0 ? String(cols[idx] ?? '').trim() : '');

  const books: ParsedImportBook[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i]);
    const title = idxTitle >= 0 ? colAt(cols, idxTitle) : String(cols[0] ?? '').trim();
    if (!title) continue;

    const rawPageCount = Number(colAt(cols, idxPages));
    const rawCurrentPage = Number(colAt(cols, idxCurrentPage));
    const pageCount = Number.isFinite(rawPageCount) && rawPageCount > 0 ? Math.min(50000, Math.round(rawPageCount)) : 0;
    const rawCur = Number.isFinite(rawCurrentPage) && rawCurrentPage > 0 ? Math.min(50000, Math.round(rawCurrentPage)) : 0;
    const currentPage = pageCount > 0 ? Math.min(pageCount, rawCur) : rawCur;
    const rawVolumes = Number(colAt(cols, idxVolumes));
    const volumeCount = Number.isFinite(rawVolumes) && rawVolumes >= 1 ? Math.min(500, Math.round(rawVolumes)) : 1;
    const rawRating = Number(colAt(cols, idxRating));
    const rating = Number.isFinite(rawRating) ? Math.max(0, Math.min(5, Math.round(rawRating))) : 0;
    const rawYear = Number(colAt(cols, idxYear));
    const publishedYear = Number.isFinite(rawYear) && rawYear > 0 ? Math.min(2100, Math.round(rawYear)) : 0;
    const tagsRaw = colAt(cols, idxTags);
    const statusRaw = colAt(cols, idxStatus);

    books.push({
      title: title.slice(0, 250),
      author: colAt(cols, idxAuthor).slice(0, 200),
      editor: colAt(cols, idxEditor).slice(0, 200),
      edition: colAt(cols, idxEdition).slice(0, 80),
      volumeCount,
      categoryLabel: colAt(cols, idxCatLabel).slice(0, 100),
      categoryKey: colAt(cols, idxCatKey).slice(0, 60),
      deweyCode: colAt(cols, idxDewey).slice(0, 20),
      cabinetName: colAt(cols, idxCabinet).slice(0, 80),
      shelfName: colAt(cols, idxShelf).slice(0, 120),
      readingStatus: statusRaw ? parseReadingStatus(statusRaw) : 'want_to_read',
      currentPage,
      pageCount,
      rating,
      placementLocked: parseBoolYesNo(colAt(cols, idxLocked)),
      loanedTo: colAt(cols, idxLoanedTo).slice(0, 120),
      isbn: colAt(cols, idxIsbn).slice(0, 32),
      publisher: colAt(cols, idxPublisher).slice(0, 160),
      publishedYear,
      tags: tagsRaw
        ? tagsRaw.split(/[،,]/).map((t) => t.trim()).filter(Boolean).slice(0, 15)
        : [],
      locationNote: colAt(cols, idxLocationNote).slice(0, 200),
    });
  }

  return { books, shelves: [], format: 'csv' };
}

export async function parseImportedLibraryFile(file: File): Promise<ParsedImportData> {
  const raw = await file.text();
  return parseImportedLibraryText(raw, file.name);
}
