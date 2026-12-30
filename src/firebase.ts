import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';

export interface CloudProjectConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  firestoreDatabaseId?: string;
}

const CUSTOM_CLOUD_STORAGE_KEY = 'khizanah_custom_cloud_config';

function normalizeConfigObject(input: unknown): CloudProjectConfig | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return null;
  }
  const raw = input as Record<string, unknown>;
  const apiKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '';
  const authDomain = typeof raw.authDomain === 'string' ? raw.authDomain.trim() : '';
  const projectId = typeof raw.projectId === 'string' ? raw.projectId.trim() : '';
  const appId = typeof raw.appId === 'string' ? raw.appId.trim() : '';

  if (!apiKey || !authDomain || !projectId || !appId) {
    return null;
  }

  const storageBucket =
    typeof raw.storageBucket === 'string' && raw.storageBucket.trim()
      ? raw.storageBucket.trim()
      : undefined;
  const messagingSenderId =
    typeof raw.messagingSenderId === 'string' && raw.messagingSenderId.trim()
      ? raw.messagingSenderId.trim()
      : undefined;
  const firestoreDatabaseId =
    typeof raw.firestoreDatabaseId === 'string' && raw.firestoreDatabaseId.trim()
      ? raw.firestoreDatabaseId.trim()
      : undefined;

  return {
    apiKey,
    authDomain,
    projectId,
    ...(storageBucket ? { storageBucket } : {}),
    ...(messagingSenderId ? { messagingSenderId } : {}),
    appId,
    ...(firestoreDatabaseId ? { firestoreDatabaseId } : {}),
  };
}

export function parseAndValidateCustomCloudConfig(
  rawJson: string
): { ok: true; config: CloudProjectConfig } | { ok: false; error: string } {
  const trimmed = String(rawJson || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'يرجى لصق كائن إعدادات JSON الخاص بسحابتك.' };
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    const config = normalizeConfigObject(parsed);
    if (!config) {
      return {
        ok: false,
        error:
          'إعدادات JSON غير مكتملة. الحقول المطلوبة هي: apiKey و authDomain و projectId و appId.',
      };
    }
    return { ok: true, config };
  } catch {
    return { ok: false, error: 'صيغة JSON غير صالحة. تأكد من الأقواس والفواصل.' };
  }
}

export function getSavedCustomCloudConfig(): CloudProjectConfig | null {
  try {
    const raw = window.localStorage.getItem(CUSTOM_CLOUD_STORAGE_KEY);
    if (!raw) return null;
    const result = parseAndValidateCustomCloudConfig(raw);
    return result.ok ? result.config : null;
  } catch {
    return null;
  }
}

export function saveCustomCloudConfig(config: CloudProjectConfig): void {
  window.localStorage.setItem(CUSTOM_CLOUD_STORAGE_KEY, JSON.stringify(config));
}

export function clearCustomCloudConfig(): void {
  window.localStorage.removeItem(CUSTOM_CLOUD_STORAGE_KEY);
}

function loadHostCloudConfig(): CloudProjectConfig | null {
  try {
    const modules = import.meta.glob('../firebase-applet-config.json', {
      eager: true,
      import: 'default',
    });
    const matched = Object.values(modules)[0];
    if (matched) {
      const unwrapped =
        typeof matched === 'object' && matched !== null && 'default' in matched
          ? (matched as { default: unknown }).default
          : matched;
      const normalized = normalizeConfigObject(unwrapped);
      if (normalized) return normalized;
    }
  } catch {
    // Optional file missing on self-hosted builds
  }

  return normalizeConfigObject({
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
    firestoreDatabaseId: import.meta.env.VITE_FIREBASE_DATABASE_ID,
  });
}

const savedCustomConfig = getSavedCustomCloudConfig();
const hostConfig = loadHostCloudConfig();
const activeConfig: CloudProjectConfig | null = savedCustomConfig ?? hostConfig;

export const isUsingCustomCloud = Boolean(savedCustomConfig);
export const isCloudConfigured = Boolean(activeConfig);
export const activeCloudProjectId = activeConfig?.projectId ?? '';

let app: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let firestoreDb: Firestore | null = null;

if (activeConfig) {
  app = initializeApp(activeConfig);
  authInstance = getAuth(app);

  const dbId = activeConfig.firestoreDatabaseId?.trim();
  const useNamedDb = Boolean(dbId && dbId !== '(default)');

  try {
    firestoreDb =
      useNamedDb && dbId
        ? initializeFirestore(
            app,
            {
              localCache: persistentLocalCache({
                tabManager: persistentMultipleTabManager(),
              }),
            },
            dbId
          )
        : initializeFirestore(app, {
            localCache: persistentLocalCache({
              tabManager: persistentMultipleTabManager(),
            }),
          });
  } catch {
    firestoreDb = useNamedDb && dbId ? getFirestore(app, dbId) : getFirestore(app);
  }
}

export const auth: Auth | null = authInstance;
export const db: Firestore | null = firestoreDb;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: { providerId?: string | null; email?: string | null }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const u = auth?.currentUser ?? null;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid ?? null,
      email: u?.email ?? null,
      emailVerified: u?.emailVerified ?? null,
      isAnonymous: u?.isAnonymous ?? null,
      tenantId: u?.tenantId ?? null,
      providerInfo:
        u?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getStandaloneUrl(): string {
  const url = new URL(window.location.href);
  if (url.hostname === '127.0.0.1') {
    url.hostname = 'localhost';
  }
  return url.toString();
}

export function normalizeLocalhostForAuth(): boolean {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return true;
  }
  return false;
}

export function isEmbeddedPreview(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export interface SignInResult {
  user: User | null;
  needsExternalBrowser: boolean;
  errorMessage: string | null;
}

const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/unauthorized-domain',
]);

export async function signInWithGoogle(): Promise<SignInResult> {
  if (!auth) {
    return {
      user: null,
      needsExternalBrowser: false,
      errorMessage:
        'لا توجد سحابة مضبوطة حالياً. يمكنك استخدام الوضع المحلي أو ربط سحابتك الخاصة من الإعدادات.',
    };
  }

  if (normalizeLocalhostForAuth()) {
    return { user: null, needsExternalBrowser: false, errorMessage: null };
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    const credential = await signInWithPopup(auth, provider);
    return {
      user: credential.user,
      needsExternalBrowser: false,
      errorMessage: null,
    };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : '';

    if (POPUP_FALLBACK_CODES.has(code)) {
      const msg =
        code === 'auth/unauthorized-domain'
          ? 'النطاق الحالي قيد التفعيل لتسجيل الدخول، انتظر لحظات وأعد المحاولة أو افتح التطبيق في نافذة متصفح مستقلة.'
          : 'تعذّر فتح نافذة تسجيل الدخول داخل هذا العرض. يمكنك فتح التطبيق في المتصفح لإتمام الدخول.';
      return {
        user: null,
        needsExternalBrowser: true,
        errorMessage: msg,
      };
    }

    return {
      user: null,
      needsExternalBrowser: isEmbeddedPreview(),
      errorMessage: 'لم يكتمل تسجيل الدخول. حاول مرة أخرى.',
    };
  }
}

export async function signOutUser(): Promise<void> {
  if (!auth) return;
  await firebaseSignOut(auth);
}
