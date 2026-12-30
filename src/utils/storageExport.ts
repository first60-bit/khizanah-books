import type { Book, LibraryBackupPayload, Shelf } from '../types';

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

export function downloadLibraryCsv(books: Book[], shelves: Shelf[]): void {
  const shelfMap = new Map(shelves.map((s) => [s.id, s]));
  const headers = [
    'العنوان',
    'المؤلف',
    'التصنيف',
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
    'ملاحظة الموقع',
  ];

  const rows = books.map((b) => {
    const shelf = shelfMap.get(b.shelfId);
    return [
      b.title,
      b.author,
      b.categoryLabel,
      b.deweyCode,
      shelf?.cabinetName || '',
      shelf?.name || '',
      b.readingStatus,
      b.currentPage,
      b.pageCount,
      b.rating,
      b.placementLocked ? 'نعم' : 'لا',
      b.loanedTo,
      b.isbn,
      b.publisher,
      b.publishedYear || '',
      b.locationNote,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  // Add UTF-8 BOM for proper Arabic display in Excel
  const csv = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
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

export interface ParsedImportData {
  books: Array<Partial<Book>>;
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

export async function parseImportedLibraryFile(
  file: File
): Promise<ParsedImportData> {
  const raw = await file.text();
  const trimmed = raw.replace(/^\uFEFF/, '').trim();

  if (file.name.toLowerCase().endsWith('.json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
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

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const findIndex = (candidates: string[]) =>
    headers.findIndex((h) => candidates.some((c) => h.includes(c)));

  const idxTitle = findIndex(['العنوان', 'title', 'اسم الكتاب']);
  const idxAuthor = findIndex(['المؤلف', 'author']);
  const idxDewey = findIndex(['ديوي', 'dewey']);
  const idxIsbn = findIndex(['isbn', 'ردمك']);
  const idxPages = findIndex(['إجمالي', 'pages', 'صفحات']);
  const idxPublisher = findIndex(['الناشر', 'publisher']);
  const idxYear = findIndex(['سنة', 'year']);

  const books: Array<Partial<Book>> = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i]);
    const title = idxTitle >= 0 ? cols[idxTitle] : cols[0];
    if (!title) continue;
    books.push({
      title: title.slice(0, 240),
      author: (idxAuthor >= 0 ? cols[idxAuthor] : '').slice(0, 190),
      deweyCode: (idxDewey >= 0 ? cols[idxDewey] : '').slice(0, 18),
      isbn: (idxIsbn >= 0 ? cols[idxIsbn] : '').slice(0, 30),
      pageCount: idxPages >= 0 ? Number(cols[idxPages]) || 0 : 0,
      publisher: (idxPublisher >= 0 ? cols[idxPublisher] : '').slice(0, 150),
      publishedYear: idxYear >= 0 ? Number(cols[idxYear]) || 0 : 0,
    });
  }

  return { books, shelves: [], format: 'csv' };
}
