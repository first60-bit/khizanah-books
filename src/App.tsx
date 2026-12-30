import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { ExternalLink, LogIn } from 'lucide-react';
import { AddBookModal } from './components/AddBookModal';
import { BookDetailDrawer } from './components/BookDetailDrawer';
import { BookshelfView } from './components/BookshelfView';
import { BottomNav } from './components/BottomNav';
import { Header } from './components/Header';
import { LibraryMapManager } from './components/LibraryMapManager';
import { ReadingQuotesView } from './components/ReadingQuotesView';
import { StorageSettingsView } from './components/StorageSettingsView';
import {
  createArabicStarterShelves,
  createDeweyPresetShelves,
  createShariaPresetShelves,
  getCategoryMeta,
  PREVIEW_BOOKS,
  PREVIEW_SHELVES,
} from './data/deweyCatalog';
import {
  classifyBook,
  computeAutoReorganizePlan,
  normalizeArabic,
} from './engine/classifier';
import {
  activeCloudProjectId,
  auth,
  db,
  getStandaloneUrl,
  handleFirestoreError,
  isCloudConfigured,
  isEmbeddedPreview,
  isUsingCustomCloud,
  normalizeLocalhostForAuth,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import { pickCoverColor } from './utils/coverImage';
import {
  generateLocalId,
  loadLocalWorkspace,
  saveLocalWorkspace,
} from './utils/localStore';
import {
  getPersonalCloudConfig,
  getStorageEngineMode,
  isPersonalCloudConfigured,
  pullFromPersonalCloud,
  pushToPersonalCloud,
  savePersonalCloudConfig,
  saveStorageEngineMode,
  type PersonalCloudConfig,
  type StorageEngineMode,
} from './utils/personalCloud';
import {
  chooseLocalSaveFile,
  downloadLibraryCsv,
  downloadLibraryJson,
  parseImportedLibraryFile,
  writeBackupToHandle,
} from './utils/storageExport';
import type {
  AppTab,
  Book,
  ClassificationMode,
  LibraryBackupPayload,
  LibrarySettings,
  MatchType,
  PlacementRule,
  Quote,
  ReadingStatus,
  ReorgMove,
  Shelf,
  ShelfType,
  ThemeMode,
} from './types';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DEFAULT_SETTINGS: LibrarySettings = {
  ownerId: 'preview',
  libraryName: 'مكتبتي الشخصية',
  defaultLocationMode: 'both',
  defaultClassificationMode: 'auto',
  storagePreference: 'cloud',
  localBackupLabel: '',
  theme: 'light',
  createdAt: 1735520000000,
  updatedAt: 1735520000000,
};

const VALID_SHELF_TYPES = new Set<ShelfType>(['physical', 'virtual']);
const VALID_READING_STATUS = new Set<ReadingStatus>([
  'want_to_read',
  'reading',
  'finished',
  'paused',
  'wishlist',
]);
const VALID_CLASS_MODES = new Set<ClassificationMode>(['auto', 'dewey', 'manual']);
const VALID_MATCH_TYPES = new Set<MatchType>([
  'author',
  'keyword',
  'category',
  'dewey_prefix',
]);

function sanitizeHttpUrl(raw: string): string {
  const trimmed = String(raw || '').trim().slice(0, 500);
  if (!trimmed) return '';
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  return '';
}

function sanitizeCoverUrl(raw: string): string {
  const trimmed = String(raw || '').trim().slice(0, 120000);
  if (!trimmed) return '';
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:image/jpeg;base64,') ||
    trimmed.startsWith('data:image/jpg;base64,') ||
    trimmed.startsWith('data:image/png;base64,') ||
    trimmed.startsWith('data:image/webp;base64,')
  ) {
    return trimmed;
  }
  return '';
}

function sanitizeHexColor(raw: string, fallback = '#1E4D3B'): string {
  return /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : fallback;
}

function clampEpochMs(val: unknown, fallback: number): number {
  const num = Number(val);
  if (Number.isFinite(num) && num >= 1000000000000 && num <= 9999999999999) {
    return Math.round(num);
  }
  return fallback;
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function sanitizeRestoredShelf(
  raw: Partial<Shelf>,
  ownerId: string,
  fallbackIndex: number,
  now: number
): Omit<Shelf, 'id'> {
  const deweyStart = clampNum(raw.deweyStart, 0, 999, 0);
  const deweyEnd = clampNum(raw.deweyEnd, deweyStart, 999, Math.max(deweyStart, 999));
  return {
    ownerId,
    name: String(raw.name || `رف ${fallbackIndex + 1}`).trim().slice(0, 120) || 'رف',
    shelfType: VALID_SHELF_TYPES.has(raw.shelfType as ShelfType)
      ? (raw.shelfType as ShelfType)
      : 'physical',
    room: String(raw.room || '').slice(0, 80),
    cabinetName: String(raw.cabinetName || '').slice(0, 80),
    shelfNumber: clampNum(raw.shelfNumber, 0, 1000, fallbackIndex + 1),
    categoryKey: String(raw.categoryKey || 'general').trim().slice(0, 60) || 'general',
    deweyStart,
    deweyEnd,
    capacity: clampNum(raw.capacity, 1, 500, 30),
    color: sanitizeHexColor(String(raw.color || '#1E4D3B')),
    keywords: Array.isArray(raw.keywords)
      ? raw.keywords.map((k) => String(k).trim().slice(0, 60)).filter(Boolean).slice(0, 30)
      : [],
    sortOrder: clampNum(raw.sortOrder, 0, 10000, fallbackIndex + 1),
    createdAt: clampEpochMs(raw.createdAt, now),
    updatedAt: clampEpochMs(raw.updatedAt, now),
  };
}

function sanitizeRestoredBook(
  raw: Partial<Book>,
  ownerId: string,
  mappedShelfId: string,
  now: number
): Omit<Book, 'id'> | null {
  const title = String(raw.title || '').trim().slice(0, 250);
  if (!title) return null;
  const pageCount = clampNum(raw.pageCount, 0, 50000, 0);
  const rawCurrent = clampNum(raw.currentPage, 0, 50000, 0);
  const currentPage = pageCount > 0 ? Math.min(pageCount, rawCurrent) : rawCurrent;
  return {
    ownerId,
    title,
    author: String(raw.author || '').slice(0, 200),
    editor: String(raw.editor || '').slice(0, 200),
    publisher: String(raw.publisher || '').slice(0, 160),
    edition: String(raw.edition || '').slice(0, 80),
    volumeCount: clampNum(raw.volumeCount, 1, 500, 1),
    publishedYear: clampNum(raw.publishedYear, 0, 2100, 0),
    pageCount,
    currentPage,
    isbn: String(raw.isbn || '').slice(0, 32),
    description: String(raw.description || '').slice(0, 3000),
    coverUrl: sanitizeCoverUrl(String(raw.coverUrl || '')),
    coverColor: sanitizeHexColor(String(raw.coverColor || pickCoverColor(title))),
    categoryKey: String(raw.categoryKey || 'general').trim().slice(0, 60) || 'general',
    categoryLabel: String(raw.categoryLabel || '').slice(0, 100),
    deweyCode: String(raw.deweyCode || '').slice(0, 20),
    classificationMode: VALID_CLASS_MODES.has(raw.classificationMode as ClassificationMode)
      ? (raw.classificationMode as ClassificationMode)
      : 'auto',
    classificationReason: String(raw.classificationReason || '').slice(0, 280),
    classificationConfidence: clampNum(raw.classificationConfidence, 0, 100, 75),
    shelfId: mappedShelfId.slice(0, 128),
    locationNote: String(raw.locationNote || '').slice(0, 200),
    positionInShelf: clampNum(raw.positionInShelf, 0, 10000, 1),
    placementLocked: Boolean(raw.placementLocked),
    readingStatus: VALID_READING_STATUS.has(raw.readingStatus as ReadingStatus)
      ? (raw.readingStatus as ReadingStatus)
      : 'want_to_read',
    rating: clampNum(raw.rating, 0, 5, 0),
    tags: Array.isArray(raw.tags)
      ? raw.tags.map((t) => String(t).trim().slice(0, 40)).filter(Boolean).slice(0, 15)
      : [],
    loanedTo: String(raw.loanedTo || '').slice(0, 120),
    loanDate: String(raw.loanDate || '').slice(0, 32),
    wishlistStore: String(raw.wishlistStore || '').slice(0, 120),
    wishlistPrice: clampNum(raw.wishlistPrice, 0, 1000000, 0),
    wishlistUrl: sanitizeHttpUrl(String(raw.wishlistUrl || '')),
    notes: String(raw.notes || '').slice(0, 2000),
    createdAt: clampEpochMs(raw.createdAt, now),
    updatedAt: clampEpochMs(raw.updatedAt, now),
  };
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [needsBrowserLink, setNeedsBrowserLink] = useState(false);

  const [storageEngineMode, setStorageEngineMode] = useState<StorageEngineMode>(() =>
    getStorageEngineMode(isCloudConfigured)
  );
  const [personalCloud, setPersonalCloud] = useState<PersonalCloudConfig>(() =>
    getPersonalCloudConfig()
  );
  const [personalSyncStatus, setPersonalSyncStatus] = useState<
    'idle' | 'syncing' | 'synced' | 'error'
  >('idle');
  const [mutationVersion, setMutationVersion] = useState(0);

  const isLocalMode = storageEngineMode === 'personal_local' || !isCloudConfigured;
  const isWorkspaceActive = isLocalMode || Boolean(user);

  const [settings, setSettings] = useState<LibrarySettings>(DEFAULT_SETTINGS);
  const [shelves, setShelves] = useState<Shelf[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [rules, setRules] = useState<PlacementRule[]>([]);

  const [activeTab, setActiveTab] = useState<AppTab>('library');
  const [searchQuery, setSearchQuery] = useState('');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addModalScanMode, setAddModalScanMode] = useState(false);
  const [editingBook, setEditingBook] = useState<Book | null>(null);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [toast, setToast] = useState<string | null>(null);

  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [localFileLabel, setLocalFileLabel] = useState('');
  const localFileHandleRef = useRef<FileSystemFileHandle | null>(null);
  const seededUidRef = useRef<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  useEffect(() => {
    normalizeLocalhostForAuth();
    if (isEmbeddedPreview()) {
      setNeedsBrowserLink(true);
    }
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const persistLocal = useCallback(
    async (
      next: {
        settings?: LibrarySettings;
        shelves?: Shelf[];
        books?: Book[];
        quotes?: Quote[];
        rules?: PlacementRule[];
      },
      bumpSync = true
    ) => {
      const nextSettings = next.settings ?? settings;
      const nextShelves = next.shelves ?? shelves;
      const nextBooks = next.books ?? books;
      const nextQuotes = next.quotes ?? quotes;
      const nextRules = next.rules ?? rules;

      if (next.settings) setSettings(nextSettings);
      if (next.shelves) setShelves(nextShelves);
      if (next.books) setBooks(nextBooks);
      if (next.quotes) setQuotes(nextQuotes);
      if (next.rules) setRules(nextRules);

      await saveLocalWorkspace({
        settings: nextSettings,
        shelves: nextShelves,
        books: nextBooks,
        quotes: nextQuotes,
        rules: nextRules,
        updatedAt: Date.now(),
      });

      if (bumpSync) {
        setMutationVersion((v) => v + 1);
      }

      if (
        nextSettings.storagePreference === 'cloud_and_file' &&
        localFileHandleRef.current
      ) {
        await writeBackupToHandle(localFileHandleRef.current, {
          app: 'khizanah-smart-library',
          version: 1,
          exportedAt: new Date().toISOString(),
          settings: nextSettings,
          shelves: nextShelves,
          books: nextBooks,
          quotes: nextQuotes,
          placementRules: nextRules,
        });
      }
    },
    [settings, shelves, books, quotes, rules]
  );

  const seedNewUserWorkspace = useCallback(
    async (uid: string) => {
      if (!db || seededUidRef.current === uid) return;
      seededUidRef.current = uid;
      const settingsRef = doc(db, 'librarySettings', uid);
      try {
        const snap = await getDoc(settingsRef);
        if (snap.exists()) return;

        const now = Date.now();
        const batch = writeBatch(db);
        const initialSettings: LibrarySettings = {
          ownerId: uid,
          libraryName: 'مكتبتي الشخصية',
          defaultLocationMode: 'both',
          defaultClassificationMode: 'auto',
          storagePreference: 'cloud',
          localBackupLabel: '',
          theme: 'light',
          createdAt: now,
          updatedAt: now,
        };
        batch.set(settingsRef, initialSettings);

        const starterShelves = createArabicStarterShelves(uid, now);
        for (const shelf of starterShelves) {
          const ref = doc(collection(db, 'shelves'));
          batch.set(ref, shelf);
        }

        await batch.commit();
        showToast('تم تجهيز خريطة رفوف مكتبتك الأولى بنجاح');
      } catch (err) {
        seededUidRef.current = null;
        handleFirestoreError(err, OperationType.WRITE, `librarySettings/${uid}`);
      }
    },
    [showToast]
  );

  // Local workspace loader OR Auth listener & scoped real-time subscriptions
  useEffect(() => {
    if (isLocalMode) {
      let cancelled = false;
      setAuthError(null);
      setNeedsBrowserLink(false);
      void (async () => {
        const saved = await loadLocalWorkspace();
        if (cancelled) return;
        if (saved) {
          setSettings(saved.settings);
          setShelves(saved.shelves);
          setBooks(saved.books);
          setQuotes(saved.quotes);
          setRules(saved.rules);
          if (saved.settings.theme === 'dark' || saved.settings.theme === 'light') {
            setTheme(saved.settings.theme);
          }
        } else {
          const now = Date.now();
          const initialSettings: LibrarySettings = {
            ...DEFAULT_SETTINGS,
            ownerId: 'local',
            createdAt: now,
            updatedAt: now,
          };
          const starterShelves: Shelf[] = createArabicStarterShelves('local', now).map(
            (s, idx) => ({
              ...s,
              id: `local-shelf-${idx + 1}`,
            })
          );
          setSettings(initialSettings);
          setShelves(starterShelves);
          setBooks([]);
          setQuotes([]);
          setRules([]);
          await saveLocalWorkspace({
            settings: initialSettings,
            shelves: starterShelves,
            books: [],
            quotes: [],
            rules: [],
            updatedAt: now,
          });
        }
        setAuthReady(true);
      })();
      return () => {
        cancelled = true;
      };
    }

    if (!auth || !db) {
      setAuthReady(true);
      return;
    }

    const activeAuth = auth;
    const activeDb = db;
    let unsubs: Unsubscribe[] = [];

    const clearSubs = () => {
      unsubs.forEach((u) => u());
      unsubs = [];
    };

    const unsubAuth = onAuthStateChanged(activeAuth, (currentUser) => {
      clearSubs();
      setUser(currentUser);
      setAuthReady(true);

      if (!currentUser) {
        setSettings(DEFAULT_SETTINGS);
        setShelves([]);
        setBooks([]);
        setQuotes([]);
        setRules([]);
        setSelectedBookId(null);
        return;
      }

      setAuthError(null);
      setNeedsBrowserLink(false);
      const uid = currentUser.uid;
      void seedNewUserWorkspace(uid);

      unsubs.push(
        onSnapshot(
          doc(activeDb, 'librarySettings', uid),
          (snap) => {
            if (snap.exists()) {
              const data = snap.data() as LibrarySettings;
              setSettings(data);
              if (data.theme === 'dark' || data.theme === 'light') {
                setTheme(data.theme);
              }
            }
          },
          (err) => handleFirestoreError(err, OperationType.GET, `librarySettings/${uid}`)
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(activeDb, 'shelves'), where('ownerId', '==', uid)),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<Shelf, 'id'>) }))
              .sort((a, b) => a.sortOrder - b.sortOrder);
            setShelves(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'shelves')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(activeDb, 'books'), where('ownerId', '==', uid)),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<Book, 'id'>) }))
              .sort((a, b) => b.updatedAt - a.updatedAt);
            setBooks(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'books')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(activeDb, 'quotes'), where('ownerId', '==', uid)),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<Quote, 'id'>) }))
              .sort((a, b) => b.createdAt - a.createdAt);
            setQuotes(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'quotes')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(activeDb, 'placementRules'), where('ownerId', '==', uid)),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<PlacementRule, 'id'>) }))
              .sort((a, b) => b.createdAt - a.createdAt);
            setRules(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'placementRules')
        )
      );
    });

    return () => {
      clearSubs();
      unsubAuth();
    };
  }, [isLocalMode, seedNewUserWorkspace]);

  const buildBackupPayload = useCallback(
    (): LibraryBackupPayload => ({
      app: 'khizanah-smart-library',
      version: 1,
      exportedAt: new Date().toISOString(),
      settings,
      shelves: isWorkspaceActive ? shelves : PREVIEW_SHELVES,
      books: isWorkspaceActive ? books : PREVIEW_BOOKS,
      quotes,
      placementRules: rules,
    }),
    [settings, shelves, books, quotes, rules, isWorkspaceActive]
  );

  // Refs for debounced personal cloud auto-sync
  const latestBackupRef = useRef<LibraryBackupPayload>(buildBackupPayload());
  const personalCloudRef = useRef<PersonalCloudConfig>(personalCloud);
  const workspaceActiveRef = useRef<boolean>(isWorkspaceActive);

  useEffect(() => {
    latestBackupRef.current = buildBackupPayload();
  }, [buildBackupPayload]);

  useEffect(() => {
    personalCloudRef.current = personalCloud;
  }, [personalCloud]);

  useEffect(() => {
    workspaceActiveRef.current = isWorkspaceActive;
  }, [isWorkspaceActive]);

  // Debounced auto-sync to personal cloud (only after user mutations)
  useEffect(() => {
    if (mutationVersion === 0) return;
    const cfgAtSchedule = personalCloudRef.current;
    if (
      !workspaceActiveRef.current ||
      cfgAtSchedule.provider === 'none' ||
      !cfgAtSchedule.autoSync ||
      !isPersonalCloudConfigured(cfgAtSchedule)
    ) {
      return;
    }

    const timer = window.setTimeout(async () => {
      const cfg = personalCloudRef.current;
      if (
        !workspaceActiveRef.current ||
        cfg.provider === 'none' ||
        !cfg.autoSync ||
        !isPersonalCloudConfigured(cfg)
      ) {
        return;
      }
      setPersonalSyncStatus('syncing');
      const res = await pushToPersonalCloud(cfg, latestBackupRef.current);
      if (res.ok) {
        const updated: PersonalCloudConfig = {
          ...cfg,
          lastSyncedAt: res.syncedAt || Date.now(),
          lastSyncError: '',
          github: res.gistId ? { ...cfg.github, gistId: res.gistId } : cfg.github,
        };
        savePersonalCloudConfig(updated);
        setPersonalCloud(updated);
        setPersonalSyncStatus('synced');
      } else {
        const updated: PersonalCloudConfig = {
          ...cfg,
          lastSyncError: res.error || 'تعذّرت المزامنة التلقائية',
        };
        savePersonalCloudConfig(updated);
        setPersonalCloud(updated);
        setPersonalSyncStatus('error');
      }
    }, 2500);

    return () => window.clearTimeout(timer);
  }, [mutationVersion]);

  // Optionally mirror changes to the user's selected local backup file
  const mirrorToLocalFileIfEnabled = useCallback(async () => {
    if (settings.storagePreference === 'cloud_and_file' && localFileHandleRef.current) {
      await writeBackupToHandle(localFileHandleRef.current, buildBackupPayload());
    }
  }, [settings.storagePreference, buildBackupPayload]);

  const handleSavePersonalCloud = useCallback((cfg: PersonalCloudConfig) => {
    savePersonalCloudConfig(cfg);
    setPersonalCloud(cfg);
    setPersonalSyncStatus(cfg.provider === 'none' ? 'idle' : 'synced');
  }, []);

  const handlePushPersonalCloud = useCallback(
    async (
      cfgOverride?: PersonalCloudConfig
    ): Promise<{ ok: boolean; error?: string; gistId?: string; syncedAt?: number }> => {
      const cfg = cfgOverride ?? personalCloud;
      setPersonalSyncStatus('syncing');
      const res = await pushToPersonalCloud(cfg, buildBackupPayload());
      if (res.ok) {
        const updated: PersonalCloudConfig = {
          ...cfg,
          lastSyncedAt: res.syncedAt || Date.now(),
          lastSyncError: '',
          github: res.gistId ? { ...cfg.github, gistId: res.gistId } : cfg.github,
        };
        savePersonalCloudConfig(updated);
        setPersonalCloud(updated);
        setPersonalSyncStatus('synced');
        showToast('تم رفع نسخة مكتبتك إلى سحابتك الخاصة');
        return { ok: true, gistId: res.gistId, syncedAt: updated.lastSyncedAt };
      }
      const updated: PersonalCloudConfig = {
        ...cfg,
        lastSyncError: res.error || 'تعذّر الرفع',
      };
      savePersonalCloudConfig(updated);
      setPersonalCloud(updated);
      setPersonalSyncStatus('error');
      return { ok: false, error: res.error };
    },
    [personalCloud, buildBackupPayload, showToast]
  );

  const handleSignIn = useCallback(async (): Promise<User | null> => {
    const res = await signInWithGoogle();
    if (res.needsExternalBrowser) {
      setNeedsBrowserLink(true);
    }
    if (res.errorMessage) {
      setAuthError(res.errorMessage);
    }
    if (res.user) {
      setAuthError(null);
      setNeedsBrowserLink(false);
      await seedNewUserWorkspace(res.user.uid);
    }
    return res.user;
  }, [seedNewUserWorkspace]);

  const ensureSignedIn = useCallback(async (): Promise<User | null> => {
    if (isLocalMode) return null;
    if (auth?.currentUser) return auth.currentUser;
    showToast('سجّل الدخول بحساب Google لحفظ ومزامنة مكتبتك');
    return handleSignIn();
  }, [isLocalMode, handleSignIn, showToast]);

  const handlePullPersonalCloud = useCallback(
    async (
      cfgOverride?: PersonalCloudConfig
    ): Promise<{ ok: boolean; error?: string }> => {
      const cfg = cfgOverride ?? personalCloud;
      setPersonalSyncStatus('syncing');
      const res = await pullFromPersonalCloud(cfg);
      if (!res.ok || !res.payload) {
        const updated: PersonalCloudConfig = {
          ...cfg,
          lastSyncError: res.error || 'تعذّرت الاستعادة',
        };
        savePersonalCloudConfig(updated);
        setPersonalCloud(updated);
        setPersonalSyncStatus('error');
        return { ok: false, error: res.error };
      }

      const now = Date.now();
      const pulled = res.payload;

      if (isLocalMode) {
        const ownerId = 'local';
        const nextSettings: LibrarySettings = {
          ownerId,
          libraryName:
            String(pulled.settings?.libraryName || settings.libraryName).slice(0, 120) ||
            'مكتبتي الشخصية',
          defaultLocationMode:
            pulled.settings?.defaultLocationMode === 'physical' ||
            pulled.settings?.defaultLocationMode === 'virtual'
              ? pulled.settings.defaultLocationMode
              : 'both',
          defaultClassificationMode: VALID_CLASS_MODES.has(
            pulled.settings?.defaultClassificationMode as ClassificationMode
          )
            ? (pulled.settings!.defaultClassificationMode as ClassificationMode)
            : 'auto',
          storagePreference:
            pulled.settings?.storagePreference === 'cloud_and_file'
              ? 'cloud_and_file'
              : 'cloud',
          localBackupLabel: String(
            pulled.settings?.localBackupLabel || settings.localBackupLabel
          ).slice(0, 160),
          theme: pulled.settings?.theme === 'dark' ? 'dark' : 'light',
          createdAt: clampEpochMs(pulled.settings?.createdAt, settings.createdAt || now),
          updatedAt: now,
        };

        const shelfIdMap = new Map<string, string>();
        const nextShelves: Shelf[] = pulled.shelves.map((raw, idx) => {
          const oldId = String(raw.id || `shelf-${idx + 1}`);
          const newId = oldId.startsWith('preview-') ? generateLocalId('shelf') : oldId;
          shelfIdMap.set(oldId, newId);
          return {
            id: newId,
            ...sanitizeRestoredShelf(raw, ownerId, idx, now),
          };
        });

        const bookIdMap = new Map<string, string>();
        const nextBooks: Book[] = [];
        for (const raw of pulled.books) {
          const oldId = String(raw.id || generateLocalId('book'));
          const mappedShelfId = raw.shelfId ? shelfIdMap.get(raw.shelfId) || '' : '';
          const sanitized = sanitizeRestoredBook(raw, ownerId, mappedShelfId, now);
          if (!sanitized) continue;
          const newId = oldId.startsWith('preview-') ? generateLocalId('book') : oldId;
          bookIdMap.set(oldId, newId);
          nextBooks.push({ id: newId, ...sanitized });
        }

        const nextQuotes: Quote[] = (pulled.quotes || [])
          .filter((q) => bookIdMap.has(String(q.bookId || '')) && String(q.text || '').trim())
          .map((q) => ({
            id: generateLocalId('quote'),
            ownerId,
            bookId: bookIdMap.get(String(q.bookId))!,
            bookTitle: String(q.bookTitle || 'كتاب').slice(0, 250) || 'كتاب',
            text: String(q.text).slice(0, 2000),
            pageNumber: clampNum(q.pageNumber, 0, 50000, 0),
            comment: String(q.comment || '').slice(0, 800),
            createdAt: clampEpochMs(q.createdAt, now),
          }));

        const nextRules: PlacementRule[] = (pulled.placementRules || [])
          .filter(
            (r) =>
              shelfIdMap.has(String(r.targetShelfId || '')) &&
              String(r.matchValue || '').trim() &&
              VALID_MATCH_TYPES.has(r.matchType as MatchType)
          )
          .map((r) => ({
            id: generateLocalId('rule'),
            ownerId,
            matchType: r.matchType as MatchType,
            matchValue: String(r.matchValue).slice(0, 120),
            targetShelfId: shelfIdMap.get(String(r.targetShelfId))!,
            createdAt: clampEpochMs(r.createdAt, now),
          }));

        await persistLocal(
          {
            settings: nextSettings,
            shelves: nextShelves,
            books: nextBooks,
            quotes: nextQuotes,
            rules: nextRules,
          },
          false
        );
        setTheme(nextSettings.theme);
      } else {
        const currentUser = await ensureSignedIn();
        if (!currentUser || !db) {
          setPersonalSyncStatus('error');
          return {
            ok: false,
            error: 'سجّل الدخول أولاً لاستعادة النسخة داخل السحابة الافتراضية أو حوّل إلى الوضع المحلي.',
          };
        }
        const activeDb = db;
        const uid = currentUser.uid;

        const commitChunked = async (
          ops: Array<(batch: ReturnType<typeof writeBatch>) => void>
        ) => {
          for (let i = 0; i < ops.length; i += 400) {
            const batch = writeBatch(activeDb);
            const slice = ops.slice(i, i + 400);
            for (const op of slice) op(batch);
            await batch.commit();
          }
        };

        try {
          // 1. Shelves first so ownsShelf() passes for books and placementRules
          const shelfIdMap = new Map<string, string>();
          const shelfOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
          pulled.shelves.forEach((raw, idx) => {
            const ref = doc(collection(activeDb, 'shelves'));
            if (raw.id) shelfIdMap.set(String(raw.id), ref.id);
            const data = sanitizeRestoredShelf(raw, uid, idx, now);
            shelfOps.push((batch) => batch.set(ref, data));
          });
          await commitChunked(shelfOps);

          // 2. Books second so ownsBook() passes for quotes
          const bookIdMap = new Map<string, string>();
          const bookOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
          for (const raw of pulled.books) {
            const mappedShelfId = raw.shelfId ? shelfIdMap.get(String(raw.shelfId)) || '' : '';
            const data = sanitizeRestoredBook(raw, uid, mappedShelfId, now);
            if (!data) continue;
            const ref = doc(collection(activeDb, 'books'));
            if (raw.id) bookIdMap.set(String(raw.id), ref.id);
            bookOps.push((batch) => batch.set(ref, data));
          }
          await commitChunked(bookOps);

          // 3. Quotes & placement rules
          const extraOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
          for (const q of pulled.quotes || []) {
            const mappedBookId = bookIdMap.get(String(q.bookId || ''));
            const text = String(q.text || '').trim().slice(0, 2000);
            if (!mappedBookId || !text) continue;
            const ref = doc(collection(activeDb, 'quotes'));
            const bookTitle = String(q.bookTitle || 'كتاب').trim().slice(0, 250) || 'كتاب';
            extraOps.push((batch) =>
              batch.set(ref, {
                ownerId: uid,
                bookId: mappedBookId,
                bookTitle,
                text,
                pageNumber: clampNum(q.pageNumber, 0, 50000, 0),
                comment: String(q.comment || '').slice(0, 800),
                createdAt: clampEpochMs(q.createdAt, now),
              })
            );
          }

          for (const r of pulled.placementRules || []) {
            const mappedShelfId = shelfIdMap.get(String(r.targetShelfId || ''));
            const matchValue = String(r.matchValue || '').trim().slice(0, 120);
            if (
              !mappedShelfId ||
              !matchValue ||
              !VALID_MATCH_TYPES.has(r.matchType as MatchType)
            ) {
              continue;
            }
            const ref = doc(collection(activeDb, 'placementRules'));
            extraOps.push((batch) =>
              batch.set(ref, {
                ownerId: uid,
                matchType: r.matchType,
                matchValue,
                targetShelfId: mappedShelfId,
                createdAt: clampEpochMs(r.createdAt, now),
              })
            );
          }
          await commitChunked(extraOps);
        } catch (err) {
          setPersonalSyncStatus('error');
          handleFirestoreError(err, OperationType.WRITE, 'personalCloudRestore');
        }
      }

      const updated: PersonalCloudConfig = {
        ...cfg,
        lastSyncedAt: Date.now(),
        lastSyncError: '',
      };
      savePersonalCloudConfig(updated);
      setPersonalCloud(updated);
      setPersonalSyncStatus('synced');
      showToast(`تمت استعادة ${pulled.books.length} كتاب من سحابتك الخاصة`);
      return { ok: true };
    },
    [personalCloud, isLocalMode, settings, persistLocal, ensureSignedIn, showToast]
  );

  const handleSwitchStorageMode = useCallback(
    async (nextMode: StorageEngineMode) => {
      if (nextMode === 'host_cloud' && !isCloudConfigured) {
        showToast('لا توجد سحابة مضبوطة حالياً؛ أدخل إعدادات سحابتك في تبويب «سحابة مخصصة» أولاً.');
        return;
      }

      if (nextMode === 'personal_local' && !isLocalMode && user && (shelves.length > 0 || books.length > 0)) {
        await saveLocalWorkspace({
          settings: { ...settings, ownerId: 'local' },
          shelves: shelves.map((s) => ({ ...s, ownerId: 'local' })),
          books: books.map((b) => ({ ...b, ownerId: 'local' })),
          quotes: quotes.map((q) => ({ ...q, ownerId: 'local' })),
          rules: rules.map((r) => ({ ...r, ownerId: 'local' })),
          updatedAt: Date.now(),
        });
      }

      saveStorageEngineMode(nextMode);
      setStorageEngineMode(nextMode);
      showToast(
        nextMode === 'personal_local'
          ? 'تم التبديل إلى الوضع المحلي + سحابتك الخاصة'
          : 'تم التبديل إلى المزامنة السحابية الافتراضية'
      );
    },
    [isLocalMode, user, settings, shelves, books, quotes, rules, showToast]
  );

  const handleSignOut = async () => {
    await signOutUser();
    showToast('تم تسجيل الخروج');
  };

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
      showToast('تم تثبيت تطبيق خِزَانة على جهازك');
    }
  };

  const handleToggleTheme = async () => {
    const next: ThemeMode = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    if (isLocalMode) {
      await persistLocal({
        settings: { ...settings, theme: next, updatedAt: Date.now() },
      });
      return;
    }
    if (auth?.currentUser && db) {
      const uid = auth.currentUser.uid;
      try {
        await updateDoc(doc(db, 'librarySettings', uid), {
          theme: next,
          updatedAt: Date.now(),
        });
        setMutationVersion((v) => v + 1);
      } catch {
        // Ignore before settings doc initializes
      }
    }
  };

  const handleUpdateSettings = async (patch: Partial<LibrarySettings>) => {
    const now = Date.now();
    const mutableFields = {
      libraryName: (patch.libraryName ?? settings.libraryName).slice(0, 120) || 'مكتبتي الشخصية',
      defaultLocationMode: patch.defaultLocationMode ?? settings.defaultLocationMode,
      defaultClassificationMode:
        patch.defaultClassificationMode ?? settings.defaultClassificationMode,
      storagePreference: patch.storagePreference ?? settings.storagePreference,
      localBackupLabel: (patch.localBackupLabel ?? settings.localBackupLabel).slice(0, 160),
      theme: patch.theme ?? theme,
      updatedAt: now,
    };

    if (isLocalMode) {
      await persistLocal({
        settings: {
          ...settings,
          ...mutableFields,
          ownerId: 'local',
        },
      });
      showToast('تم حفظ الإعدادات');
      return;
    }

    const currentUser = await ensureSignedIn();
    if (!currentUser || !db) return;
    const uid = currentUser.uid;
    const settingsRef = doc(db, 'librarySettings', uid);
    try {
      const existingSnap = await getDoc(settingsRef);
      if (existingSnap.exists()) {
        await updateDoc(settingsRef, mutableFields);
      } else {
        await setDoc(settingsRef, {
          ownerId: uid,
          ...mutableFields,
          createdAt: now,
        });
      }
      setMutationVersion((v) => v + 1);
      showToast('تم حفظ الإعدادات');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `librarySettings/${uid}`);
    }
  };

  const handleChooseLocalFile = async () => {
    const picked = await chooseLocalSaveFile();
    if (!picked.supported) {
      showToast('المتصفح لا يدعم اختيار ملف مباشر، استخدم زر حفظ نسخة (JSON)');
      return;
    }
    if (!picked.handle) return;
    localFileHandleRef.current = picked.handle;
    setLocalFileLabel(picked.label);
    const ok = await writeBackupToHandle(picked.handle, buildBackupPayload());
    if (ok) {
      showToast(`تم حفظ النسخة في: ${picked.label}`);
      if (isLocalMode || auth?.currentUser) {
        await handleUpdateSettings({
          storagePreference: 'cloud_and_file',
          localBackupLabel: picked.label,
        });
      }
    } else {
      showToast('تعذّر الكتابة في الملف المختار');
    }
  };

  const handleSaveBook = async (
    bookData: Omit<Book, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    editingId?: string,
    newRule?: Omit<PlacementRule, 'id' | 'ownerId' | 'createdAt'>
  ) => {
    const now = Date.now();
    if (isLocalMode) {
      const ownerId = 'local';
      const sanitizedPayload: Omit<Book, 'id'> = {
        ...bookData,
        ownerId,
        editor: String(bookData.editor || '').slice(0, 200),
        edition: String(bookData.edition || '').slice(0, 80),
        volumeCount: clampNum(bookData.volumeCount, 1, 500, 1),
        coverColor: sanitizeHexColor(bookData.coverColor),
        coverUrl: sanitizeCoverUrl(bookData.coverUrl),
        wishlistUrl: sanitizeHttpUrl(bookData.wishlistUrl),
        createdAt: editingId
          ? books.find((b) => b.id === editingId)?.createdAt || now
          : now,
        updatedAt: now,
      };
      const nextBooks = editingId
        ? books.map((b) => (b.id === editingId ? { id: editingId, ...sanitizedPayload } : b))
        : [{ id: generateLocalId('book'), ...sanitizedPayload }, ...books];
      const nextRules =
        newRule && newRule.targetShelfId
          ? [
              {
                id: generateLocalId('rule'),
                ownerId,
                matchType: newRule.matchType,
                matchValue: newRule.matchValue.slice(0, 120),
                targetShelfId: newRule.targetShelfId,
                createdAt: now,
              },
              ...rules,
            ]
          : rules;
      await persistLocal({ books: nextBooks, rules: nextRules });
      const shelfName = shelves.find((s) => s.id === sanitizedPayload.shelfId)?.name;
      showToast(
        editingId
          ? 'تم تحديث بيانات الكتاب'
          : sanitizedPayload.readingStatus === 'wishlist'
          ? 'أُضيف الكتاب إلى قائمة الشراء'
          : shelfName
          ? `تم حفظ الكتاب في «${shelfName}»`
          : 'تم حفظ الكتاب في المكتبة'
      );
      return;
    }

    const currentUser = await ensureSignedIn();
    if (!currentUser || !db) return;
    const uid = currentUser.uid;

    const sanitizedPayload: Omit<Book, 'id'> = {
      ...bookData,
      ownerId: uid,
      editor: String(bookData.editor || '').slice(0, 200),
      edition: String(bookData.edition || '').slice(0, 80),
      volumeCount: clampNum(bookData.volumeCount, 1, 500, 1),
      coverColor: sanitizeHexColor(bookData.coverColor),
      coverUrl: sanitizeCoverUrl(bookData.coverUrl),
      wishlistUrl: sanitizeHttpUrl(bookData.wishlistUrl),
      createdAt: editingId
        ? books.find((b) => b.id === editingId)?.createdAt || now
        : now,
      updatedAt: now,
    };

    try {
      if (editingId) {
        await updateDoc(doc(db, 'books', editingId), sanitizedPayload);
        showToast('تم تحديث بيانات الكتاب');
      } else {
        const ref = doc(collection(db, 'books'));
        await setDoc(ref, sanitizedPayload);
        const shelfName = shelves.find((s) => s.id === sanitizedPayload.shelfId)?.name;
        showToast(
          sanitizedPayload.readingStatus === 'wishlist'
            ? 'أُضيف الكتاب إلى قائمة الشراء'
            : shelfName
            ? `تم حفظ الكتاب في «${shelfName}»`
            : 'تم حفظ الكتاب في المكتبة'
        );
      }

      if (newRule && newRule.targetShelfId) {
        const ruleRef = doc(collection(db, 'placementRules'));
        await setDoc(ruleRef, {
          ownerId: uid,
          matchType: newRule.matchType,
          matchValue: newRule.matchValue.slice(0, 120),
          targetShelfId: newRule.targetShelfId,
          createdAt: now,
        });
      }

      setMutationVersion((v) => v + 1);
      void mirrorToLocalFileIfEnabled();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'books');
    }
  };

  const handleUpdateBook = async (bookId: string, patch: Partial<Book>) => {
    const existing = books.find((b) => b.id === bookId);
    if (!existing) return;

    const safePageCount = Math.max(0, Math.min(50000, Math.round(patch.pageCount ?? existing.pageCount)));
    const rawCurrentPage = Math.max(0, Math.min(50000, Math.round(patch.currentPage ?? existing.currentPage)));
    const safeCurrentPage = safePageCount > 0 ? Math.min(safePageCount, rawCurrentPage) : rawCurrentPage;

    const merged: Omit<Book, 'id'> = {
      ownerId: isLocalMode ? 'local' : existing.ownerId,
      title: (patch.title ?? existing.title).slice(0, 250),
      author: (patch.author ?? existing.author).slice(0, 200),
      editor: (patch.editor ?? existing.editor ?? '').slice(0, 200),
      publisher: (patch.publisher ?? existing.publisher).slice(0, 160),
      edition: (patch.edition ?? existing.edition ?? '').slice(0, 80),
      volumeCount: clampNum(patch.volumeCount ?? existing.volumeCount, 1, 500, 1),
      publishedYear: patch.publishedYear ?? existing.publishedYear,
      pageCount: safePageCount,
      currentPage: safeCurrentPage,
      isbn: (patch.isbn ?? existing.isbn).slice(0, 32),
      description: (patch.description ?? existing.description).slice(0, 3000),
      coverUrl: sanitizeCoverUrl(patch.coverUrl ?? existing.coverUrl),
      coverColor: sanitizeHexColor(patch.coverColor ?? existing.coverColor),
      categoryKey: (patch.categoryKey ?? existing.categoryKey).slice(0, 60),
      categoryLabel: (patch.categoryLabel ?? existing.categoryLabel).slice(0, 100),
      deweyCode: (patch.deweyCode ?? existing.deweyCode).slice(0, 20),
      classificationMode: patch.classificationMode ?? existing.classificationMode,
      classificationReason: (patch.classificationReason ?? existing.classificationReason).slice(0, 280),
      classificationConfidence: patch.classificationConfidence ?? existing.classificationConfidence,
      shelfId: (patch.shelfId ?? existing.shelfId).slice(0, 128),
      locationNote: (patch.locationNote ?? existing.locationNote).slice(0, 200),
      positionInShelf: patch.positionInShelf ?? existing.positionInShelf,
      placementLocked: patch.placementLocked ?? existing.placementLocked,
      readingStatus: patch.readingStatus ?? existing.readingStatus,
      rating: patch.rating ?? existing.rating,
      tags: (patch.tags ?? existing.tags).slice(0, 15),
      loanedTo: (patch.loanedTo ?? existing.loanedTo).slice(0, 120),
      loanDate: (patch.loanDate ?? existing.loanDate).slice(0, 32),
      wishlistStore: (patch.wishlistStore ?? existing.wishlistStore).slice(0, 120),
      wishlistPrice: patch.wishlistPrice ?? existing.wishlistPrice,
      wishlistUrl: sanitizeHttpUrl(patch.wishlistUrl ?? existing.wishlistUrl),
      notes: (patch.notes ?? existing.notes).slice(0, 2000),
      createdAt: existing.createdAt,
      updatedAt: Date.now(),
    };

    if (isLocalMode) {
      const nextBooks = books.map((b) => (b.id === bookId ? { id: bookId, ...merged } : b));
      await persistLocal({ books: nextBooks });
      showToast('تم حفظ التحديث');
      return;
    }

    const currentUser = await ensureSignedIn();
    if (!currentUser || !db) return;

    try {
      await setDoc(doc(db, 'books', bookId), merged);
      setMutationVersion((v) => v + 1);
      showToast('تم حفظ التحديث');
      void mirrorToLocalFileIfEnabled();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `books/${bookId}`);
    }
  };

  const handleMoveBook = async (book: Book, shelfId: string, lock: boolean) => {
    const target = shelves.find((s) => s.id === shelfId);
    const maxPos = books
      .filter((b) => b.shelfId === shelfId && b.id !== book.id && b.readingStatus !== 'wishlist')
      .reduce((max, b) => Math.max(max, Math.round(b.positionInShelf || 0)), 0);
    await handleUpdateBook(book.id, {
      shelfId,
      positionInShelf: maxPos + 1,
      placementLocked: lock,
      classificationReason: lock
        ? `تم التثبيت يدوياً في «${target?.name || 'رف آخر'}»`
        : book.classificationReason,
    });
  };

  const handleDeleteBook = async (bookId: string) => {
    if (isLocalMode) {
      const nextBooks = books.filter((b) => b.id !== bookId);
      const nextQuotes = quotes.filter((q) => q.bookId !== bookId);
      await persistLocal({ books: nextBooks, quotes: nextQuotes });
      showToast('تم حذف الكتاب من المكتبة');
      return;
    }

    const currentUser = await ensureSignedIn();
    if (!currentUser || !db) return;
    try {
      const batch = writeBatch(db);
      const bookQuotes = quotes.filter((q) => q.bookId === bookId);
      for (const q of bookQuotes) {
        batch.delete(doc(db, 'quotes', q.id));
      }
      batch.delete(doc(db, 'books', bookId));
      await batch.commit();
      setMutationVersion((v) => v + 1);
      showToast('تم حذف الكتاب من المكتبة');
      void mirrorToLocalFileIfEnabled();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `books/${bookId}`);
    }
  };

  const handleAddQuote = async (
    book: Book,
    text: string,
    pageNumber: number,
    comment: string
  ) => {
    if (book.id.startsWith('preview-')) {
      showToast('اختر كتاباً من مكتبتك الخاصة بعد إضافة كتبك لحفظ الاقتباس');
      return;
    }

    if (isLocalMode) {
      const newQuote: Quote = {
        id: generateLocalId('quote'),
        ownerId: 'local',
        bookId: book.id,
        bookTitle: book.title.slice(0, 250),
        text: text.slice(0, 2000),
        pageNumber: Math.max(0, Math.min(50000, Math.round(pageNumber || 0))),
        comment: comment.slice(0, 800),
        createdAt: Date.now(),
      };
      await persistLocal({ quotes: [newQuote, ...quotes] });
      showToast('تم حفظ الاقتباس');
      return;
    }

    const currentUser = await ensureSignedIn();
    if (!currentUser || !db) return;
    try {
      await setDoc(doc(collection(db, 'quotes')), {
        ownerId: currentUser.uid,
        bookId: book.id,
        bookTitle: book.title.slice(0, 250),
        text: text.slice(0, 2000),
        pageNumber: Math.max(0, Math.min(50000, Math.round(pageNumber || 0))),
        comment: comment.slice(0, 800),
        createdAt: Date.now(),
      });
      setMutationVersion((v) => v + 1);
      showToast('تم حفظ الاقتباس');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'quotes');
    }
  };

  const handleDeleteQuote = async (quoteId: string) => {
    if (isLocalMode) {
      await persistLocal({ quotes: quotes.filter((q) => q.id !== quoteId) });
      showToast('تم حذف الاقتباس');
      return;
    }

    const currentUser = await ensureSignedIn();
    if (!currentUser || !db) return;
    try {
      await deleteDoc(doc(db, 'quotes', quoteId));
      setMutationVersion((v) => v + 1);
      showToast('تم حذف الاقتباس');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `quotes/${quoteId}`);
    }
  };

  const handleAddShelf = async (
    shelfData: Omit<Shelf, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => {
    const now = Date.now();
    if (isLocalMode) {
      const nextShelf: Shelf = {
        id: generateLocalId('shelf'),
        ...shelfData,
        ownerId: 'local',
        color: sanitizeHexColor(shelfData.color),
        createdAt: now,
        updatedAt: now,
      };
      await persistLocal({
        shelves: [...shelves, nextShelf].sort((a, b) => a.sortOrder - b.sortOrder),
      });
      showToast('تمت إضافة الرف بنجاح');
      return;
    }

    const currentUser = await ensureSignedIn();
    if (!currentUser || !db) return;
    try {
      await setDoc(doc(collection(db, 'shelves')), {
        ...shelfData,
        ownerId: currentUser.uid,
        color: sanitizeHexColor(shelfData.color),
        createdAt: now,
        updatedAt: now,
      });
      setMutationVersion((v) => v + 1);
      showToast('تمت إضافة الرف بنجاح');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'shelves');
    }
  };

  const handleDeleteShelf = async (shelfId: string) => {
    const fallbackShelf = shelves.find((s) => s.id !== shelfId);
    if (isLocalMode) {
      const now = Date.now();
      const nextShelves = shelves.filter((s) => s.id !== shelfId);
      const nextBooks = books.map((b) =>
        b.shelfId === shelfId ? { ...b, shelfId: fallbackShelf?.id || '', updatedAt: now } : b
      );
      const nextRules = rules.filter((r) => r.targetShelfId !== shelfId);
      await persistLocal({ shelves: nextShelves, books: nextBooks, rules: nextRules });
      showToast('تم حذف الرف ونقل الكتب المرتبطة به');
      return;
    }

    const currentUser = await ensureSignedIn();
    if (!currentUser || !db) return;
    const affectedBooks = books.filter((b) => b.shelfId === shelfId);
    const affectedRules = rules.filter((r) => r.targetShelfId === shelfId);

    try {
      const batch = writeBatch(db);
      for (const b of affectedBooks) {
        batch.update(doc(db, 'books', b.id), {
          shelfId: fallbackShelf?.id || '',
          updatedAt: Date.now(),
        });
      }
      for (const r of affectedRules) {
        batch.delete(doc(db, 'placementRules', r.id));
      }
      batch.delete(doc(db, 'shelves', shelfId));
      await batch.commit();
      setMutationVersion((v) => v + 1);
      showToast('تم حذف الرف ونقل الكتب المرتبطة به');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `shelves/${shelfId}`);
    }
  };

  const handleApplyPreset = async (preset: 'arabic' | 'sharia' | 'dewey') => {
    const now = Date.now();
    const offset = shelves.length;
    const toastMsg =
      preset === 'dewey'
        ? 'تمت إضافة رفوف تصنيف ديوي (000–900)'
        : preset === 'sharia'
        ? 'تمت إضافة رفوف قالب المكتبة الشرعية المفصّل'
        : 'تمت إضافة رفوف قالب المكتبة العربية';

    if (isLocalMode) {
      const rawList =
        preset === 'dewey'
          ? createDeweyPresetShelves('local', now)
          : preset === 'sharia'
          ? createShariaPresetShelves('local', now)
          : createArabicStarterShelves('local', now);
      const added: Shelf[] = rawList.map((s, idx) => ({
        id: generateLocalId('shelf'),
        ...s,
        sortOrder: offset + idx + 1,
      }));
      await persistLocal({ shelves: [...shelves, ...added] });
      showToast(toastMsg);
      return;
    }

    const currentUser = await ensureSignedIn();
    if (!currentUser || !db) return;
    const activeDb = db;
    const list =
      preset === 'dewey'
        ? createDeweyPresetShelves(currentUser.uid, now)
        : preset === 'sharia'
        ? createShariaPresetShelves(currentUser.uid, now)
        : createArabicStarterShelves(currentUser.uid, now);

    try {
      const batch = writeBatch(activeDb);
      list.forEach((shelf, idx) => {
        batch.set(doc(collection(activeDb, 'shelves')), {
          ...shelf,
          sortOrder: offset + idx + 1,
        });
      });
      await batch.commit();
      setMutationVersion((v) => v + 1);
      showToast(toastMsg);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'shelves');
    }
  };

  const handleAddRule = async (
    ruleData: Omit<PlacementRule, 'id' | 'ownerId' | 'createdAt'>
  ) => {
    if (ruleData.targetShelfId.startsWith('preview-')) {
      showToast('اختر رفاً من مكتبتك الخاصة بعد تسجيل الدخول لحفظ القاعدة');
      return;
    }

    if (isLocalMode) {
      const nextRule: PlacementRule = {
        id: generateLocalId('rule'),
        ownerId: 'local',
        matchType: ruleData.matchType,
        matchValue: ruleData.matchValue.slice(0, 120),
        targetShelfId: ruleData.targetShelfId,
        createdAt: Date.now(),
      };
      await persistLocal({ rules: [nextRule, ...rules] });
      showToast('تم حفظ قاعدة التسكين الآلي');
      return;
    }

    const currentUser = await ensureSignedIn();
    if (!currentUser || !db) return;
    try {
      await setDoc(doc(collection(db, 'placementRules')), {
        ownerId: currentUser.uid,
        matchType: ruleData.matchType,
        matchValue: ruleData.matchValue.slice(0, 120),
        targetShelfId: ruleData.targetShelfId,
        createdAt: Date.now(),
      });
      setMutationVersion((v) => v + 1);
      showToast('تم حفظ قاعدة التسكين الآلي');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'placementRules');
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    if (isLocalMode) {
      await persistLocal({ rules: rules.filter((r) => r.id !== ruleId) });
      showToast('تم حذف القاعدة');
      return;
    }

    const currentUser = await ensureSignedIn();
    if (!currentUser || !db) return;
    try {
      await deleteDoc(doc(db, 'placementRules', ruleId));
      setMutationVersion((v) => v + 1);
      showToast('تم حذف القاعدة');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `placementRules/${ruleId}`);
    }
  };

  const handlePreviewReorg = (): ReorgMove[] =>
    computeAutoReorganizePlan(
      books,
      shelves,
      rules,
      settings.defaultClassificationMode
    );

  const handleApplyReorg = async (moves: ReorgMove[]) => {
    if (moves.length === 0) return;
    const now = Date.now();

    if (isLocalMode) {
      const movesMap = new Map(moves.map((m) => [m.bookId, m]));
      const nextBooks = books.map((b) => {
        const m = movesMap.get(b.id);
        if (!m || b.placementLocked) return b;
        return {
          ...b,
          shelfId: m.toShelfId,
          categoryKey: m.newCategoryKey,
          categoryLabel: m.newCategoryLabel,
          deweyCode: m.newDeweyCode,
          positionInShelf: m.newPosition,
          classificationConfidence: m.confidence,
          classificationReason: m.reason.slice(0, 280),
          updatedAt: now,
        };
      });
      await persistLocal({ books: nextBooks });
      showToast(`تم إعادة تنظيم ${moves.length} كتاب في أماكنها الأنسب`);
      return;
    }

    const currentUser = await ensureSignedIn();
    if (!currentUser || !db) return;
    try {
      const batch = writeBatch(db);
      for (const m of moves) {
        const existing = books.find((b) => b.id === m.bookId);
        if (!existing || existing.placementLocked) continue;
        batch.update(doc(db, 'books', m.bookId), {
          shelfId: m.toShelfId,
          categoryKey: m.newCategoryKey,
          categoryLabel: m.newCategoryLabel,
          deweyCode: m.newDeweyCode,
          positionInShelf: m.newPosition,
          classificationConfidence: m.confidence,
          classificationReason: m.reason.slice(0, 280),
          updatedAt: now,
        });
      }
      await batch.commit();
      setMutationVersion((v) => v + 1);
      showToast(`تم إعادة تنظيم ${moves.length} كتاب في أماكنها الأنسب`);
      void mirrorToLocalFileIfEnabled();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'books');
    }
  };

  const handleMoveWishlistToLibrary = async (book: Book) => {
    const suggestion = classifyBook({
      title: book.title,
      author: book.author,
      description: book.description,
      tags: book.tags,
      deweyOverride: book.deweyCode || undefined,
      mode: settings.defaultClassificationMode === 'manual' ? 'auto' : settings.defaultClassificationMode,
      shelves,
      books,
      rules,
      excludeBookId: book.id,
    });
    await handleUpdateBook(book.id, {
      readingStatus: 'want_to_read',
      shelfId: suggestion.shelfId,
      categoryKey: suggestion.categoryKey,
      categoryLabel: suggestion.categoryLabel,
      deweyCode: suggestion.deweyCode,
      positionInShelf: suggestion.positionInShelf,
      classificationConfidence: suggestion.confidence,
      classificationReason: suggestion.reason,
      placementLocked: false,
    });
    showToast(`نُقل الكتاب وصُنّف آلياً في «${suggestion.shelfName}»`);
  };

  const handleImportFile = async (file: File) => {
    try {
      const parsed = await parseImportedLibraryFile(file);
      if (parsed.books.length === 0) {
        showToast('لم يُعثر على كتب صالحة داخل الملف');
        return;
      }

      const now = Date.now();
      const batchItems = parsed.books.slice(0, 150);

      const findShelfByName = (list: Shelf[], rawName?: string, rawCabinet?: string): Shelf | null => {
        const targetName = normalizeArabic(rawName || '');
        if (!targetName) return null;
        const targetCab = normalizeArabic(rawCabinet || '');
        if (targetCab) {
          const exactBoth = list.find(
            (s) =>
              normalizeArabic(s.name) === targetName &&
              normalizeArabic(s.cabinetName || '') === targetCab
          );
          if (exactBoth) return exactBoth;
        }
        return list.find((s) => normalizeArabic(s.name) === targetName) || null;
      };

      const buildImportedBookFields = (
        raw: (typeof batchItems)[number],
        ownerId: string,
        workingShelves: Shelf[],
        existingPool: Book[],
        overrideShelfId: string
      ): Omit<Book, 'id'> | null => {
        const title = String(raw.title || '').trim().slice(0, 250);
        if (!title) return null;
        const author = String(raw.author || '').trim().slice(0, 200);
        const editor = String(raw.editor || '').trim().slice(0, 200);
        const edition = String(raw.edition || '').trim().slice(0, 80);
        const volumeCount = clampNum(raw.volumeCount, 1, 500, 1);
        const explicitCategoryKey = String(raw.categoryKey || '').trim().slice(0, 60);
        const explicitDewey = String(raw.deweyCode || '').trim().slice(0, 20);
        const hasValidExplicitCat =
          explicitCategoryKey && explicitCategoryKey !== 'general';
        const pageCount = clampNum(raw.pageCount, 0, 50000, 0);
        const rawCur = clampNum(raw.currentPage, 0, 50000, 0);
        const currentPage = pageCount > 0 ? Math.min(pageCount, rawCur) : rawCur;
        const readingStatus: ReadingStatus = VALID_READING_STATUS.has(
          raw.readingStatus as ReadingStatus
        )
          ? (raw.readingStatus as ReadingStatus)
          : 'want_to_read';
        const placementLocked = Boolean(raw.placementLocked);

        const suggestion = classifyBook({
          title,
          author,
          description: String(raw.description || ''),
          tags: Array.isArray(raw.tags) ? raw.tags.map(String).slice(0, 15) : [],
          volumeCount,
          deweyOverride: explicitDewey && explicitDewey !== '000' ? explicitDewey : undefined,
          mode:
            explicitDewey && explicitDewey !== '000'
              ? 'dewey'
              : settings.defaultClassificationMode === 'manual'
              ? 'auto'
              : settings.defaultClassificationMode,
          shelves: workingShelves,
          books: existingPool,
          rules,
        });

        const finalCatKey = hasValidExplicitCat ? explicitCategoryKey : suggestion.categoryKey;
        const catMeta = getCategoryMeta(finalCatKey);
        const finalShelfId =
          readingStatus === 'wishlist'
            ? ''
            : overrideShelfId || suggestion.shelfId;
        const maxPos = finalShelfId
          ? existingPool
              .filter((b) => b.shelfId === finalShelfId && b.readingStatus !== 'wishlist')
              .reduce((max, b) => Math.max(max, Math.round(b.positionInShelf || 0)), 0)
          : 0;

        return {
          ownerId,
          title,
          author,
          editor,
          publisher: String(raw.publisher || '').slice(0, 160),
          edition,
          volumeCount,
          publishedYear: clampNum(raw.publishedYear, 0, 2100, 0),
          pageCount,
          currentPage,
          isbn: String(raw.isbn || '').slice(0, 32),
          description: String(raw.description || '').slice(0, 3000),
          coverUrl: sanitizeCoverUrl(String(raw.coverUrl || '')),
          coverColor: sanitizeHexColor(String(raw.coverColor || pickCoverColor(title))),
          categoryKey: finalCatKey,
          categoryLabel: String(raw.categoryLabel || '').slice(0, 100) || catMeta.label,
          deweyCode: explicitDewey || suggestion.deweyCode,
          classificationMode:
            placementLocked
              ? 'manual'
              : explicitDewey && explicitDewey !== '000'
              ? 'dewey'
              : 'auto',
          classificationReason: placementLocked
            ? `استيراد مع تثبيت يدوي في «${workingShelves.find((s) => s.id === finalShelfId)?.name || 'رف مستورد'}»`
            : suggestion.reason.slice(0, 280),
          classificationConfidence: placementLocked ? 100 : suggestion.confidence,
          shelfId: finalShelfId,
          locationNote: String(raw.locationNote || '').slice(0, 200),
          positionInShelf: readingStatus === 'wishlist' ? 0 : maxPos + 1,
          placementLocked,
          readingStatus,
          rating: clampNum(raw.rating, 0, 5, 0),
          tags: Array.isArray(raw.tags)
            ? raw.tags.map((t) => String(t).trim().slice(0, 40)).filter(Boolean).slice(0, 15)
            : [],
          loanedTo: String(raw.loanedTo || '').slice(0, 120),
          loanDate: String(raw.loanDate || '').slice(0, 32),
          wishlistStore: String(raw.wishlistStore || '').slice(0, 120),
          wishlistPrice: clampNum(raw.wishlistPrice, 0, 1000000, 0),
          wishlistUrl: sanitizeHttpUrl(String(raw.wishlistUrl || '')),
          notes: String(raw.notes || '').slice(0, 2000),
          createdAt: now,
          updatedAt: now,
        };
      };

      if (isLocalMode) {
        let workingShelves = [...shelves];
        if (workingShelves.length === 0) {
          workingShelves = createArabicStarterShelves('local', now).map((s, idx) => ({
            id: `local-shelf-${idx + 1}`,
            ...s,
          }));
        }

        const addedBooks: Book[] = [];
        for (const raw of batchItems) {
          let matchedShelf = findShelfByName(workingShelves, raw.shelfName, raw.cabinetName);
          if (!matchedShelf && raw.shelfName?.trim()) {
            const catKey =
              raw.categoryKey && raw.categoryKey !== 'general' ? raw.categoryKey : 'general';
            const catMeta = getCategoryMeta(catKey);
            const createdShelf: Shelf = {
              id: generateLocalId('shelf'),
              ownerId: 'local',
              name: raw.shelfName.trim().slice(0, 120),
              shelfType: 'physical',
              room: 'المكتبة',
              cabinetName: (raw.cabinetName || 'الخزانة المستوردة').trim().slice(0, 80),
              shelfNumber: workingShelves.length + 1,
              categoryKey: catKey,
              deweyStart: catMeta.deweyRange[0],
              deweyEnd: catMeta.deweyRange[1],
              capacity: 30,
              color: catMeta.color,
              keywords: [],
              sortOrder: workingShelves.length + 1,
              createdAt: now,
              updatedAt: now,
            };
            workingShelves = [...workingShelves, createdShelf];
            matchedShelf = createdShelf;
          }

          const built = buildImportedBookFields(
            raw,
            'local',
            workingShelves,
            [...addedBooks, ...books],
            matchedShelf?.id || ''
          );
          if (!built) continue;
          addedBooks.push({ id: generateLocalId('book'), ...built });
        }

        await persistLocal({
          shelves: workingShelves,
          books: [...addedBooks, ...books],
        });
        showToast(`تم استيراد ${addedBooks.length} كتاب مع حفظ بياناتها وتصنيفها`);
        return;
      }

      const currentUser = await ensureSignedIn();
      if (!currentUser || !db) return;
      const uid = currentUser.uid;
      let workingShelves = [...shelves];
      const newShelfWrites: Array<{ id: string; data: Omit<Shelf, 'id'> }> = [];

      if (workingShelves.length === 0) {
        const created: Shelf[] = [];
        for (const s of createArabicStarterShelves(uid, now)) {
          const ref = doc(collection(db, 'shelves'));
          newShelfWrites.push({ id: ref.id, data: s });
          created.push({ ...s, id: ref.id });
        }
        workingShelves = created;
      }

      const builtBooks: Array<Omit<Book, 'id'>> = [];
      const tempPool: Book[] = [...books];
      for (const raw of batchItems) {
        let matchedShelf = findShelfByName(workingShelves, raw.shelfName, raw.cabinetName);
        if (!matchedShelf && raw.shelfName?.trim()) {
          const catKey =
            raw.categoryKey && raw.categoryKey !== 'general' ? raw.categoryKey : 'general';
          const catMeta = getCategoryMeta(catKey);
          const ref = doc(collection(db, 'shelves'));
          const data: Omit<Shelf, 'id'> = {
            ownerId: uid,
            name: raw.shelfName.trim().slice(0, 120),
            shelfType: 'physical',
            room: 'المكتبة',
            cabinetName: (raw.cabinetName || 'الخزانة المستوردة').trim().slice(0, 80),
            shelfNumber: workingShelves.length + 1,
            categoryKey: catKey,
            deweyStart: catMeta.deweyRange[0],
            deweyEnd: catMeta.deweyRange[1],
            capacity: 30,
            color: catMeta.color,
            keywords: [],
            sortOrder: workingShelves.length + 1,
            createdAt: now,
            updatedAt: now,
          };
          newShelfWrites.push({ id: ref.id, data });
          matchedShelf = { id: ref.id, ...data };
          workingShelves = [...workingShelves, matchedShelf];
        }

        const built = buildImportedBookFields(
          raw,
          uid,
          workingShelves,
          tempPool,
          matchedShelf?.id || ''
        );
        if (!built) continue;
        builtBooks.push(built);
        tempPool.push({ id: `tmp-${builtBooks.length}`, ...built });
      }

      // Commit shelves first so Firestore ownsShelf() passes for imported books
      if (newShelfWrites.length > 0) {
        const shelfBatch = writeBatch(db);
        for (const sw of newShelfWrites) {
          shelfBatch.set(doc(db, 'shelves', sw.id), sw.data);
        }
        await shelfBatch.commit();
      }

      const bookBatch = writeBatch(db);
      for (const b of builtBooks) {
        bookBatch.set(doc(collection(db, 'books')), b);
      }
      await bookBatch.commit();
      setMutationVersion((v) => v + 1);
      showToast(`تم استيراد ${builtBooks.length} كتاب مع حفظ بياناتها وتصنيفها`);
    } catch {
      showToast('تعذّر قراءة الملف، تأكد من صيغة JSON أو CSV');
    }
  };

  const displayShelves = isWorkspaceActive ? shelves : PREVIEW_SHELVES;
  const displayBooks = isWorkspaceActive ? books : PREVIEW_BOOKS;
  const selectedBook = displayBooks.find((b) => b.id === selectedBookId) || null;
  const standaloneUrl = getStandaloneUrl();
  const personalCloudActive = isPersonalCloudConfigured(personalCloud);

  const openAddModal = () => {
    setEditingBook(null);
    setAddModalScanMode(false);
    setAddModalOpen(true);
  };

  const openScanModal = () => {
    setEditingBook(null);
    setAddModalScanMode(true);
    setAddModalOpen(true);
  };

  return (
    <div className="app-shell">
      <Header
        libraryName={settings.libraryName}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        searchQuery={searchQuery}
        onSearchChange={(q) => {
          setSearchQuery(q);
          if (q.trim() && activeTab !== 'library') setActiveTab('library');
        }}
        onOpenAdd={openAddModal}
        onOpenScan={openScanModal}
        theme={theme}
        onToggleTheme={() => void handleToggleTheme()}
        user={user}
        isLocalMode={isLocalMode}
        personalCloudActive={personalCloudActive}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
        canInstall={Boolean(installPrompt)}
        onInstallPwa={() => void handleInstallPwa()}
      />

      {!isLocalMode && !user && authReady && (
        <div className="preview-banner">
          <div className="banner-inner">
            <span>
              أنت تتصفح نموذجاً تجريبياً من <strong>خِزَانة</strong>. سجّل الدخول بحساب Google لإنشاء مكتبتك الخاصة ومزامنة كتبك، أو اختر «الوضع المحلي + سحابتي الخاصة» من الإعدادات.
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void handleSignIn()}
            >
              <LogIn size={15} />
              تسجيل الدخول بحساب Google
            </button>
          </div>
        </div>
      )}

      {!isLocalMode && (authError || (needsBrowserLink && !user)) && (
        <div className="preview-banner">
          <div className="banner-inner auth-alert">
            <span>{authError || 'لإتمام تسجيل الدخول بسلاسة، يمكنك فتح التطبيق في نافذة متصفح مستقلة.'}</span>
            <a
              href={standaloneUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary btn-sm"
              style={{ textDecoration: 'none' }}
            >
              <ExternalLink size={14} />
              افتح في المتصفح لتسجيل الدخول
            </a>
          </div>
        </div>
      )}

      <main className="app-main">
        {activeTab === 'library' && (
          <BookshelfView
            books={displayBooks}
            shelves={displayShelves}
            locationMode={settings.defaultLocationMode}
            searchQuery={searchQuery}
            onSelectBook={(book) => setSelectedBookId(book.id)}
            onOpenAdd={openAddModal}
            onOpenScan={openScanModal}
            onPreviewReorg={handlePreviewReorg}
            onApplyReorg={handleApplyReorg}
            isPreviewMode={!isWorkspaceActive}
          />
        )}

        {activeTab === 'map' && (
          <LibraryMapManager
            shelves={displayShelves}
            books={displayBooks}
            rules={rules}
            onAddShelf={handleAddShelf}
            onDeleteShelf={handleDeleteShelf}
            onApplyPreset={handleApplyPreset}
            onAddRule={handleAddRule}
            onDeleteRule={handleDeleteRule}
          />
        )}

        {activeTab === 'quotes' && (
          <ReadingQuotesView
            books={displayBooks}
            quotes={quotes}
            onAddQuote={handleAddQuote}
            onDeleteQuote={handleDeleteQuote}
            onMoveWishlistToLibrary={handleMoveWishlistToLibrary}
            onOpenAdd={openAddModal}
          />
        )}

        {activeTab === 'settings' && (
          <StorageSettingsView
            settings={settings}
            isSignedIn={Boolean(user)}
            userEmail={user?.email ?? null}
            localFileLabel={localFileLabel}
            canInstall={Boolean(installPrompt)}
            storageEngineMode={storageEngineMode}
            isLocalMode={isLocalMode}
            isCloudConfigured={isCloudConfigured}
            isUsingCustomCloud={isUsingCustomCloud}
            activeCloudProjectId={activeCloudProjectId}
            personalCloud={personalCloud}
            personalSyncStatus={personalSyncStatus}
            onSwitchStorageMode={handleSwitchStorageMode}
            onSavePersonalCloud={handleSavePersonalCloud}
            onPushPersonalCloud={handlePushPersonalCloud}
            onPullPersonalCloud={handlePullPersonalCloud}
            onUpdateSettings={handleUpdateSettings}
            onChooseLocalFile={handleChooseLocalFile}
            onDownloadJson={() => downloadLibraryJson(buildBackupPayload())}
            onDownloadCsv={() => downloadLibraryCsv(displayBooks, displayShelves)}
            onImportFile={handleImportFile}
            onSignIn={() => void handleSignIn()}
            onInstallPwa={() => void handleInstallPwa()}
            onToggleTheme={() => void handleToggleTheme()}
            theme={theme}
          />
        )}
      </main>

      <BottomNav activeTab={activeTab} onTabChange={setActiveTab} />

      <AddBookModal
        open={addModalOpen}
        onClose={() => {
          setAddModalOpen(false);
          setAddModalScanMode(false);
          setEditingBook(null);
        }}
        shelves={displayShelves}
        books={displayBooks}
        rules={rules}
        defaultClassificationMode={settings.defaultClassificationMode}
        editingBook={editingBook}
        initialScanMode={addModalScanMode}
        onOpenAiSettings={() => setActiveTab('settings')}
        onSaveBook={handleSaveBook}
      />

      <BookDetailDrawer
        book={selectedBook}
        books={displayBooks}
        shelves={displayShelves}
        quotes={quotes}
        onClose={() => setSelectedBookId(null)}
        onEdit={(b) => {
          setSelectedBookId(null);
          setEditingBook(b);
          setAddModalScanMode(false);
          setAddModalOpen(true);
        }}
        onDelete={handleDeleteBook}
        onUpdateBook={handleUpdateBook}
        onMoveBook={handleMoveBook}
        onAddQuote={handleAddQuote}
        onDeleteQuote={handleDeleteQuote}
      />

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
