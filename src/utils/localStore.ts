import type {
  Book,
  LibrarySettings,
  PlacementRule,
  Quote,
  Shelf,
} from '../types';

export interface LocalWorkspaceState {
  settings: LibrarySettings;
  shelves: Shelf[];
  books: Book[];
  quotes: Quote[];
  rules: PlacementRule[];
  updatedAt: number;
}

const DB_NAME = 'khizanah_local_workspace_db';
const DB_VERSION = 1;
const STORE_NAME = 'workspace';
const WORKSPACE_KEY = 'main';
const FALLBACK_STORAGE_KEY = 'khizanah_local_workspace_fallback';

function openWorkspaceDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open error'));
  });
}

function isValidWorkspaceState(value: unknown): value is LocalWorkspaceState {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<LocalWorkspaceState>;
  return (
    Boolean(candidate.settings && typeof candidate.settings === 'object') &&
    Array.isArray(candidate.shelves) &&
    Array.isArray(candidate.books) &&
    Array.isArray(candidate.quotes) &&
    Array.isArray(candidate.rules)
  );
}

export async function loadLocalWorkspace(): Promise<LocalWorkspaceState | null> {
  try {
    const db = await openWorkspaceDb();
    const result = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(WORKSPACE_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (isValidWorkspaceState(result)) {
      return result;
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    const raw = window.localStorage.getItem(FALLBACK_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValidWorkspaceState(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveLocalWorkspace(state: LocalWorkspaceState): Promise<void> {
  const payload: LocalWorkspaceState = {
    ...state,
    updatedAt: state.updatedAt || Date.now(),
  };

  try {
    const db = await openWorkspaceDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(payload, WORKSPACE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    db.close();
    return;
  } catch {
    // Fallback to localStorage below
  }

  try {
    window.localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export async function clearLocalWorkspace(): Promise<void> {
  try {
    const db = await openWorkspaceDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(WORKSPACE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    db.close();
  } catch {
    // Ignore
  }
  try {
    window.localStorage.removeItem(FALLBACK_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function generateLocalId(prefix: string): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '') || 'item';
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${safePrefix}-${crypto.randomUUID()}`;
  }
  return `${safePrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
