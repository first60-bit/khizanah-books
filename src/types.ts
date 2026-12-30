export type LocationMode = 'both' | 'physical' | 'virtual';
export type ClassificationMode = 'auto' | 'dewey' | 'manual';
export type StoragePreference = 'cloud' | 'cloud_and_file';
export type ThemeMode = 'light' | 'dark';
export type ShelfType = 'physical' | 'virtual';
export type ReadingStatus =
  | 'want_to_read'
  | 'reading'
  | 'finished'
  | 'paused'
  | 'wishlist';
export type MatchType = 'author' | 'keyword' | 'category' | 'dewey_prefix';

export interface LibrarySettings {
  ownerId: string;
  libraryName: string;
  defaultLocationMode: LocationMode;
  defaultClassificationMode: ClassificationMode;
  storagePreference: StoragePreference;
  localBackupLabel: string;
  theme: ThemeMode;
  createdAt: number;
  updatedAt: number;
}

export interface Shelf {
  id: string;
  ownerId: string;
  name: string;
  shelfType: ShelfType;
  room: string;
  cabinetName: string;
  shelfNumber: number;
  categoryKey: string;
  deweyStart: number;
  deweyEnd: number;
  capacity: number;
  color: string;
  keywords: string[];
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface Book {
  id: string;
  ownerId: string;
  title: string;
  author: string;
  editor?: string;
  edition?: string;
  volumeCount?: number;
  publisher: string;
  publishedYear: number;
  pageCount: number;
  currentPage: number;
  isbn: string;
  description: string;
  coverUrl: string;
  coverColor: string;
  categoryKey: string;
  categoryLabel: string;
  deweyCode: string;
  classificationMode: ClassificationMode;
  classificationReason: string;
  classificationConfidence: number;
  shelfId: string;
  locationNote: string;
  positionInShelf: number;
  placementLocked: boolean;
  readingStatus: ReadingStatus;
  rating: number;
  tags: string[];
  loanedTo: string;
  loanDate: string;
  wishlistStore: string;
  wishlistPrice: number;
  wishlistUrl: string;
  notes: string;
  createdAt: number;
  updatedAt: number;
}

export interface Quote {
  id: string;
  ownerId: string;
  bookId: string;
  bookTitle: string;
  text: string;
  pageNumber: number;
  comment: string;
  createdAt: number;
}

export interface PlacementRule {
  id: string;
  ownerId: string;
  matchType: MatchType;
  matchValue: string;
  targetShelfId: string;
  createdAt: number;
}

export interface ExternalBookResult {
  source: 'google_books' | 'open_library' | 'merged';
  sources?: Array<'google_books' | 'open_library'>;
  title: string;
  author: string;
  publisher: string;
  publishedYear: number;
  pageCount: number;
  isbn: string;
  description: string;
  categories: string[];
  coverUrl: string;
  language: string;
}

export interface ClassificationSuggestion {
  categoryKey: string;
  categoryLabel: string;
  deweyCode: string;
  deweyLabel: string;
  shelfId: string;
  shelfName: string;
  cabinetName: string;
  room: string;
  positionInShelf: number;
  confidence: number;
  reason: string;
  isShelfFull: boolean;
  alternativeShelfId: string;
  alternativeShelfName: string;
  overflowedFromShelfId?: string;
  overflowedFromShelfName?: string;
  prevBookTitle?: string;
  nextBookTitle?: string;
}

export interface ReorgMove {
  bookId: string;
  bookTitle: string;
  bookAuthor: string;
  fromShelfId: string;
  fromShelfName: string;
  toShelfId: string;
  toShelfName: string;
  newCategoryKey: string;
  newCategoryLabel: string;
  newDeweyCode: string;
  newPosition: number;
  confidence: number;
  reason: string;
}

export type AppTab = 'library' | 'map' | 'quotes' | 'settings';
export type LibraryViewMode = 'covers' | 'spines' | 'list';
export type LibraryFilter =
  | 'all'
  | 'reading'
  | 'finished'
  | 'want_to_read'
  | 'paused'
  | 'loaned'
  | 'auto'
  | 'locked';

export interface LibraryBackupPayload {
  app: 'khizanah-smart-library' | 'raffi-smart-library';
  version: 1;
  exportedAt: string;
  settings: Partial<LibrarySettings>;
  shelves: Shelf[];
  books: Book[];
  quotes: Quote[];
  placementRules: PlacementRule[];
}
