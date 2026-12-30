import type { LibraryBackupPayload } from '../types';

export type StorageEngineMode = 'host_cloud' | 'personal_local';
export type PersonalCloudProvider = 'none' | 'github_gist' | 'webdav';

export interface GitHubGistConfig {
  token: string;
  gistId: string;
  filename: string;
}

export interface WebDavConfig {
  url: string;
  username: string;
  password: string;
}

export interface PersonalCloudConfig {
  provider: PersonalCloudProvider;
  autoSync: boolean;
  lastSyncedAt: number;
  lastSyncError: string;
  github: GitHubGistConfig;
  webdav: WebDavConfig;
}

export interface PersonalCloudTestResult {
  ok: boolean;
  message?: string;
  error?: string;
  exists?: boolean;
}

export interface PersonalCloudPushResult {
  ok: boolean;
  syncedAt?: number;
  gistId?: string;
  error?: string;
}

export interface PersonalCloudPullResult {
  ok: boolean;
  payload?: LibraryBackupPayload;
  error?: string;
}

const STORAGE_MODE_KEY = 'khizanah_storage_engine_mode';
const PERSONAL_CLOUD_KEY = 'khizanah_personal_cloud_v1';

export function createEmptyPersonalCloudConfig(): PersonalCloudConfig {
  return {
    provider: 'none',
    autoSync: true,
    lastSyncedAt: 0,
    lastSyncError: '',
    github: {
      token: '',
      gistId: '',
      filename: 'khizanah-library.json',
    },
    webdav: {
      url: '',
      username: '',
      password: '',
    },
  };
}

export function getStorageEngineMode(cloudAvailable: boolean): StorageEngineMode {
  if (!cloudAvailable) return 'personal_local';
  try {
    const raw = window.localStorage.getItem(STORAGE_MODE_KEY);
    if (raw === 'personal_local' || raw === 'host_cloud') return raw;
  } catch {
    // Ignore storage read error
  }
  return 'host_cloud';
}

export function saveStorageEngineMode(mode: StorageEngineMode): void {
  try {
    window.localStorage.setItem(STORAGE_MODE_KEY, mode);
  } catch {
    // Ignore storage write error
  }
}

export function getPersonalCloudConfig(): PersonalCloudConfig {
  const empty = createEmptyPersonalCloudConfig();
  try {
    const raw = window.localStorage.getItem(PERSONAL_CLOUD_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<PersonalCloudConfig>;
    const provider: PersonalCloudProvider =
      parsed.provider === 'github_gist' || parsed.provider === 'webdav'
        ? parsed.provider
        : 'none';
    return {
      provider,
      autoSync: typeof parsed.autoSync === 'boolean' ? parsed.autoSync : true,
      lastSyncedAt: Number(parsed.lastSyncedAt) > 0 ? Number(parsed.lastSyncedAt) : 0,
      lastSyncError: typeof parsed.lastSyncError === 'string' ? parsed.lastSyncError : '',
      github: {
        token: typeof parsed.github?.token === 'string' ? parsed.github.token : '',
        gistId: typeof parsed.github?.gistId === 'string' ? parsed.github.gistId : '',
        filename:
          typeof parsed.github?.filename === 'string' && parsed.github.filename.trim()
            ? parsed.github.filename.trim()
            : 'khizanah-library.json',
      },
      webdav: {
        url: typeof parsed.webdav?.url === 'string' ? parsed.webdav.url : '',
        username: typeof parsed.webdav?.username === 'string' ? parsed.webdav.username : '',
        password: typeof parsed.webdav?.password === 'string' ? parsed.webdav.password : '',
      },
    };
  } catch {
    return empty;
  }
}

export function savePersonalCloudConfig(cfg: PersonalCloudConfig): void {
  try {
    window.localStorage.setItem(PERSONAL_CLOUD_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore
  }
}

export function clearPersonalCloudConfig(): void {
  try {
    window.localStorage.removeItem(PERSONAL_CLOUD_KEY);
  } catch {
    // Ignore
  }
}

export function isPersonalCloudConfigured(cfg: PersonalCloudConfig): boolean {
  if (cfg.provider === 'github_gist') {
    return cfg.github.token.trim().length > 0;
  }
  if (cfg.provider === 'webdav') {
    return cfg.webdav.url.trim().startsWith('https://');
  }
  return false;
}

export function normalizeBackupPayload(raw: unknown): LibraryBackupPayload | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.books) || !Array.isArray(obj.shelves)) {
    return null;
  }

  return {
    app: obj.app === 'raffi-smart-library' ? 'raffi-smart-library' : 'khizanah-smart-library',
    version: 1,
    exportedAt:
      typeof obj.exportedAt === 'string' && obj.exportedAt
        ? obj.exportedAt
        : new Date().toISOString(),
    settings:
      obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings)
        ? (obj.settings as LibraryBackupPayload['settings'])
        : {},
    shelves: obj.shelves as LibraryBackupPayload['shelves'],
    books: obj.books as LibraryBackupPayload['books'],
    quotes: Array.isArray(obj.quotes) ? (obj.quotes as LibraryBackupPayload['quotes']) : [],
    placementRules: Array.isArray(obj.placementRules)
      ? (obj.placementRules as LibraryBackupPayload['placementRules'])
      : [],
  };
}

function githubHeaders(token: string): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token.trim()}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

function sanitizeGistFilename(raw: string): string {
  const base = String(raw || '').trim().replace(/[/\\:*?"<>|]/g, '-');
  if (!base) return 'khizanah-library.json';
  return base.endsWith('.json') ? base : `${base}.json`;
}

export async function testGitHubGistConnection(
  token: string,
  gistId?: string
): Promise<PersonalCloudTestResult> {
  const cleanToken = token.trim();
  if (!cleanToken) {
    return { ok: false, error: 'يرجى إدخال رمز الوصول الشخصي (Token).' };
  }
  try {
    const userRes = await fetch('https://api.github.com/user', {
      headers: githubHeaders(cleanToken),
    });
    if (userRes.status === 401 || userRes.status === 403) {
      return {
        ok: false,
        error: 'رمز GitHub غير صالح أو لا يملك صلاحية Gist المطلوبة.',
      };
    }
    if (!userRes.ok) {
      return { ok: false, error: `تعذّر الاتصال بحساب GitHub (رمز ${userRes.status}).` };
    }
    const userData = (await userRes.json()) as { login?: string };

    const cleanGistId = (gistId || '').trim();
    if (cleanGistId) {
      const gistRes = await fetch(
        `https://api.github.com/gists/${encodeURIComponent(cleanGistId)}`,
        { headers: githubHeaders(cleanToken) }
      );
      if (gistRes.status === 404) {
        return {
          ok: false,
          error: 'لم يُعثر على معرّف الـ Gist المحدّد. اتركه فارغاً لإنشاء ملف خاص جديد تلقائياً.',
        };
      }
      if (!gistRes.ok) {
        return { ok: false, error: `تعذّر الوصول إلى الـ Gist المحدّد (رمز ${gistRes.status}).` };
      }
      return {
        ok: true,
        exists: true,
        message: `تم التحقق بنجاح (${userData.login || 'GitHub'}) وتم العثور على الـ Gist الخاص.`,
      };
    }

    return {
      ok: true,
      exists: false,
      message: `تم الاتصال بنجاح (${userData.login || 'GitHub'}) — سيُنشأ Gist خاص سري عند أول رفع.`,
    };
  } catch {
    return { ok: false, error: 'تعذّر الاتصال بـ GitHub. تحقق من اتصال الإنترنت.' };
  }
}

export async function pushToGitHubGist(
  githubCfg: GitHubGistConfig,
  payload: LibraryBackupPayload
): Promise<PersonalCloudPushResult> {
  const token = githubCfg.token.trim();
  if (!token) {
    return { ok: false, error: 'يرجى إدخال رمز GitHub أولاً.' };
  }
  const filename = sanitizeGistFilename(githubCfg.filename);
  const gistId = githubCfg.gistId.trim();
  const content = JSON.stringify(payload, null, 2);

  try {
    const endpoint = gistId
      ? `https://api.github.com/gists/${encodeURIComponent(gistId)}`
      : 'https://api.github.com/gists';
    const res = await fetch(endpoint, {
      method: gistId ? 'PATCH' : 'POST',
      headers: {
        ...githubHeaders(token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        description: 'خزانة كتبي — نسخة مكتبتي الشخصية (Khizanah Books)',
        ...(gistId ? {} : { public: false }),
        files: {
          [filename]: { content },
        },
      }),
    });

    if (res.status === 401 || res.status === 403) {
      return { ok: false, error: 'انتهت صلاحية رمز GitHub أو لا يملك صلاحية الكتابة إلى Gist.' };
    }
    if (res.status === 404 && gistId) {
      return { ok: false, error: 'الـ Gist المحدّد غير موجود. امسح معرّف Gist لإنشاء واحد جديد.' };
    }
    if (!res.ok) {
      return { ok: false, error: `تعذّر رفع النسخة إلى GitHub Gist (رمز ${res.status}).` };
    }

    const data = (await res.json()) as { id?: string };
    return {
      ok: true,
      gistId: data.id || gistId,
      syncedAt: Date.now(),
    };
  } catch {
    return { ok: false, error: 'تعذّر رفع النسخة إلى GitHub Gist.' };
  }
}

export async function pullFromGitHubGist(
  githubCfg: GitHubGistConfig
): Promise<PersonalCloudPullResult> {
  const token = githubCfg.token.trim();
  const gistId = githubCfg.gistId.trim();
  if (!token || !gistId) {
    return { ok: false, error: 'يرجى إدخال رمز GitHub ومعرّف الـ Gist لاستعادة المكتبة.' };
  }
  const preferredName = sanitizeGistFilename(githubCfg.filename);

  try {
    const res = await fetch(
      `https://api.github.com/gists/${encodeURIComponent(gistId)}`,
      { headers: githubHeaders(token) }
    );
    if (res.status === 401 || res.status === 403) {
      return { ok: false, error: 'رمز GitHub غير صالح أو لا يملك صلاحية قراءة Gist.' };
    }
    if (res.status === 404) {
      return { ok: false, error: 'لم يُعثر على الـ Gist المحدّد.' };
    }
    if (!res.ok) {
      return { ok: false, error: `تعذّر جلب النسخة من GitHub Gist (رمز ${res.status}).` };
    }

    const data = (await res.json()) as {
      files?: Record<
        string,
        { filename?: string; content?: string; truncated?: boolean; raw_url?: string }
      >;
    };
    const filesMap = data.files || {};
    const targetFile =
      filesMap[preferredName] ||
      Object.values(filesMap).find((f) => (f.filename || '').toLowerCase().endsWith('.json'));

    if (!targetFile) {
      return { ok: false, error: 'لم يُعثر على ملف مكتبة JSON داخل هذا الـ Gist.' };
    }

    let rawContent = targetFile.content || '';
    if (targetFile.truncated && targetFile.raw_url) {
      const rawRes = await fetch(targetFile.raw_url, {
        headers: { Accept: 'application/json' },
      });
      if (!rawRes.ok) {
        return { ok: false, error: 'تعذّر تنزيل الملف الكامل من GitHub Gist.' };
      }
      rawContent = await rawRes.text();
    }

    const parsed: unknown = JSON.parse(rawContent);
    const normalized = normalizeBackupPayload(parsed);
    if (!normalized) {
      return { ok: false, error: 'ملف الـ Gist لا يحتوي على بنية مكتبة خِزَانة صالحة.' };
    }

    return { ok: true, payload: normalized };
  } catch {
    return { ok: false, error: 'تعذّر قراءة أو تحليل نسخة GitHub Gist.' };
  }
}

export async function testWebDavConnection(
  webdavCfg: WebDavConfig
): Promise<PersonalCloudTestResult> {
  if (!webdavCfg.url.trim().startsWith('https://')) {
    return { ok: false, error: 'يجب إدخال رابط WebDAV يبدأ بـ https://' };
  }
  try {
    const res = await fetch('/api/personal-cloud/webdav', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'test',
        url: webdavCfg.url.trim(),
        username: webdavCfg.username,
        password: webdavCfg.password,
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      exists?: boolean;
      message?: string;
      error?: string;
    } | null;
    if (res.ok && data?.ok) {
      return { ok: true, exists: data.exists, message: data.message };
    }
    return { ok: false, error: data?.error || 'تعذّر اختبار الاتصال بخادم WebDAV.' };
  } catch {
    return { ok: false, error: 'تعذّر التواصل مع الخادم لاختبار اتصال WebDAV.' };
  }
}

export async function pushToWebDav(
  webdavCfg: WebDavConfig,
  payload: LibraryBackupPayload
): Promise<PersonalCloudPushResult> {
  if (!webdavCfg.url.trim().startsWith('https://')) {
    return { ok: false, error: 'يجب إدخال رابط WebDAV يبدأ بـ https://' };
  }
  try {
    const res = await fetch('/api/personal-cloud/webdav', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'push',
        url: webdavCfg.url.trim(),
        username: webdavCfg.username,
        password: webdavCfg.password,
        payload,
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      syncedAt?: number;
      error?: string;
    } | null;
    if (res.ok && data?.ok) {
      return { ok: true, syncedAt: data.syncedAt || Date.now() };
    }
    return { ok: false, error: data?.error || 'تعذّر رفع النسخة إلى خادم WebDAV.' };
  } catch {
    return { ok: false, error: 'تعذّر الاتصال بخادم WebDAV لرفع النسخة.' };
  }
}

export async function pullFromWebDav(
  webdavCfg: WebDavConfig
): Promise<PersonalCloudPullResult> {
  if (!webdavCfg.url.trim().startsWith('https://')) {
    return { ok: false, error: 'يجب إدخال رابط WebDAV يبدأ بـ https://' };
  }
  try {
    const res = await fetch('/api/personal-cloud/webdav', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'pull',
        url: webdavCfg.url.trim(),
        username: webdavCfg.username,
        password: webdavCfg.password,
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      payload?: unknown;
      error?: string;
    } | null;
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || 'تعذّر استعادة النسخة من خادم WebDAV.' };
    }
    const normalized = normalizeBackupPayload(data.payload);
    if (!normalized) {
      return { ok: false, error: 'ملف WebDAV لا يحتوي على بنية مكتبة صالحة.' };
    }
    return { ok: true, payload: normalized };
  } catch {
    return { ok: false, error: 'تعذّر الاتصال بخادم WebDAV لاستعادة النسخة.' };
  }
}

export async function pushToPersonalCloud(
  config: PersonalCloudConfig,
  payload: LibraryBackupPayload
): Promise<PersonalCloudPushResult> {
  if (config.provider === 'github_gist') {
    return pushToGitHubGist(config.github, payload);
  }
  if (config.provider === 'webdav') {
    return pushToWebDav(config.webdav, payload);
  }
  return { ok: false, error: 'لم يتم تفعيل مزوّد سحابة خاصة بعد.' };
}

export async function pullFromPersonalCloud(
  config: PersonalCloudConfig
): Promise<PersonalCloudPullResult> {
  if (config.provider === 'github_gist') {
    return pullFromGitHubGist(config.github);
  }
  if (config.provider === 'webdav') {
    return pullFromWebDav(config.webdav);
  }
  return { ok: false, error: 'لم يتم تفعيل مزوّد سحابة خاصة بعد.' };
}
