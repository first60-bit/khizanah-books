import React, { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  CloudDownload,
  CloudUpload,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  HardDrive,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  clearGeminiKey,
  getCoverScanStrategy,
  getSavedGeminiKey,
  saveCoverScanStrategy,
  saveGeminiKey,
  verifyGeminiKey,
  type CoverScanStrategy,
} from '../engine/coverScanner';
import {
  clearCustomCloudConfig,
  getSavedCustomCloudConfig,
  parseAndValidateCustomCloudConfig,
  saveCustomCloudConfig,
} from '../firebase';
import {
  createEmptyPersonalCloudConfig,
  isPersonalCloudConfigured,
  testGitHubGistConnection,
  testWebDavConnection,
  type PersonalCloudConfig,
  type StorageEngineMode,
} from '../utils/personalCloud';
import { supportsFileSystemAccess } from '../utils/storageExport';
import type {
  ClassificationMode,
  LibrarySettings,
  LocationMode,
  StoragePreference,
  ThemeMode,
} from '../types';

type PersonalCloudTab = 'github_gist' | 'webdav' | 'custom_json';

interface StorageSettingsViewProps {
  settings: LibrarySettings;
  isSignedIn: boolean;
  userEmail: string | null;
  localFileLabel: string;
  canInstall: boolean;
  storageEngineMode: StorageEngineMode;
  isLocalMode: boolean;
  isCloudConfigured: boolean;
  isUsingCustomCloud: boolean;
  activeCloudProjectId: string;
  personalCloud: PersonalCloudConfig;
  personalSyncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  onSwitchStorageMode: (mode: StorageEngineMode) => Promise<void>;
  onSavePersonalCloud: (cfg: PersonalCloudConfig) => void;
  onPushPersonalCloud: (
    cfgOverride?: PersonalCloudConfig
  ) => Promise<{ ok: boolean; error?: string; gistId?: string; syncedAt?: number }>;
  onPullPersonalCloud: (
    cfgOverride?: PersonalCloudConfig
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdateSettings: (patch: Partial<LibrarySettings>) => Promise<void>;
  onChooseLocalFile: () => Promise<void>;
  onDownloadJson: () => void;
  onDownloadCsv: () => void;
  onImportFile: (file: File) => Promise<void>;
  onSignIn: () => void;
  onInstallPwa: () => void;
  onToggleTheme: () => void;
  theme: ThemeMode;
}

function formatSyncTime(ts: number): string {
  if (!ts) return 'لم تتم المزامنة بعد';
  try {
    return new Intl.DateTimeFormat('ar-SA', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleString();
  }
}

export const StorageSettingsView: React.FC<StorageSettingsViewProps> = ({
  settings,
  isSignedIn,
  userEmail,
  localFileLabel,
  canInstall,
  storageEngineMode,
  isLocalMode,
  isCloudConfigured,
  isUsingCustomCloud,
  activeCloudProjectId,
  personalCloud,
  personalSyncStatus,
  onSwitchStorageMode,
  onSavePersonalCloud,
  onPushPersonalCloud,
  onPullPersonalCloud,
  onUpdateSettings,
  onChooseLocalFile,
  onDownloadJson,
  onDownloadCsv,
  onImportFile,
  onSignIn,
  onInstallPwa,
  onToggleTheme,
  theme,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [nameDraft, setNameDraft] = useState(settings.libraryName);
  const [showIosGuide, setShowIosGuide] = useState(false);

  const [geminiKeyInput, setGeminiKeyInput] = useState(() => getSavedGeminiKey());
  const [geminiActive, setGeminiActive] = useState(() => getSavedGeminiKey().length >= 12);
  const [scanStrategy, setScanStrategy] = useState<CoverScanStrategy>(() => getCoverScanStrategy());
  const [verifyingKey, setVerifyingKey] = useState(false);
  const [keyStatusMsg, setKeyStatusMsg] = useState('');
  const [keyStatusOk, setKeyStatusOk] = useState(false);

  // Personal cloud state
  const [cloudTab, setCloudTab] = useState<PersonalCloudTab>(() =>
    personalCloud.provider === 'webdav' ? 'webdav' : 'github_gist'
  );
  const [ghToken, setGhToken] = useState(personalCloud.github.token);
  const [ghGistId, setGhGistId] = useState(personalCloud.github.gistId);
  const [ghFilename, setGhFilename] = useState(
    personalCloud.github.filename || 'khizanah-library.json'
  );
  const [davUrl, setDavUrl] = useState(personalCloud.webdav.url);
  const [davUser, setDavUser] = useState(personalCloud.webdav.username);
  const [davPass, setDavPass] = useState(personalCloud.webdav.password);
  const [autoSyncDraft, setAutoSyncDraft] = useState(personalCloud.autoSync);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudMsg, setCloudMsg] = useState('');
  const [cloudOk, setCloudOk] = useState(false);

  // Custom cloud JSON state
  const [customJsonDraft, setCustomJsonDraft] = useState(() => {
    const existing = getSavedCustomCloudConfig();
    return existing ? JSON.stringify(existing, null, 2) : '';
  });
  const [customJsonMsg, setCustomJsonMsg] = useState('');
  const [customJsonOk, setCustomJsonOk] = useState(false);

  useEffect(() => {
    setNameDraft(settings.libraryName);
  }, [settings.libraryName]);

  useEffect(() => {
    setGhGistId(personalCloud.github.gistId);
  }, [personalCloud.github.gistId]);

  useEffect(() => {
    setAutoSyncDraft(personalCloud.autoSync);
  }, [personalCloud.autoSync]);

  const hasPicker = supportsFileSystemAccess();
  const personalCloudActive = isPersonalCloudConfigured(personalCloud);

  const handleVerifyAndSaveKey = async () => {
    const candidate = geminiKeyInput.trim();
    if (!candidate) {
      setKeyStatusOk(false);
      setKeyStatusMsg('يرجى لصق مفتاح Gemini API أولاً.');
      return;
    }
    setVerifyingKey(true);
    setKeyStatusMsg('');
    const result = await verifyGeminiKey(candidate);
    setVerifyingKey(false);
    if (result.ok) {
      saveGeminiKey(candidate);
      setGeminiActive(true);
      setKeyStatusOk(true);
      setKeyStatusMsg(
        `تم التحقق وتفعيل الذكاء البصري الفائق (${result.model || 'Gemini Flash'}) لقراءة أغلفة الكتب.`
      );
    } else {
      setKeyStatusOk(false);
      setKeyStatusMsg(result.error || 'المفتاح غير صالح.');
    }
  };

  const handleRemoveKey = () => {
    clearGeminiKey();
    setGeminiKeyInput('');
    setGeminiActive(false);
    setKeyStatusOk(true);
    setKeyStatusMsg('تم حذف المفتاح من هذا المتصفح. سيعمل التطبيق بالمسح الآلي المدمج مجاناً.');
  };

  const buildDraftConfig = (provider: 'github_gist' | 'webdav'): PersonalCloudConfig => ({
    ...personalCloud,
    provider,
    autoSync: autoSyncDraft,
    github: {
      token: ghToken.trim(),
      gistId: ghGistId.trim(),
      filename: ghFilename.trim() || 'khizanah-library.json',
    },
    webdav: {
      url: davUrl.trim(),
      username: davUser,
      password: davPass,
    },
  });

  const handleTestAndSaveGithub = async () => {
    setCloudBusy(true);
    setCloudMsg('');
    const result = await testGitHubGistConnection(ghToken, ghGistId);
    setCloudBusy(false);
    if (result.ok) {
      const nextCfg = buildDraftConfig('github_gist');
      nextCfg.lastSyncError = '';
      onSavePersonalCloud(nextCfg);
      setCloudOk(true);
      setCloudMsg(result.message || 'تم ربط GitHub Gist الخاص وحفظ الإعداد.');
    } else {
      setCloudOk(false);
      setCloudMsg(result.error || 'تعذّر التحقق من رمز GitHub.');
    }
  };

  const handleTestAndSaveWebDav = async () => {
    setCloudBusy(true);
    setCloudMsg('');
    const result = await testWebDavConnection({
      url: davUrl.trim(),
      username: davUser,
      password: davPass,
    });
    setCloudBusy(false);
    if (result.ok) {
      const nextCfg = buildDraftConfig('webdav');
      nextCfg.lastSyncError = '';
      onSavePersonalCloud(nextCfg);
      setCloudOk(true);
      setCloudMsg(result.message || 'تم ربط خادم WebDAV وحفظ الإعداد.');
    } else {
      setCloudOk(false);
      setCloudMsg(result.error || 'تعذّر التحقق من اتصال WebDAV.');
    }
  };

  const handleManualPush = async (provider: 'github_gist' | 'webdav') => {
    const draft = buildDraftConfig(provider);
    setCloudBusy(true);
    setCloudMsg('');
    const res = await onPushPersonalCloud(draft);
    setCloudBusy(false);
    if (res.ok) {
      if (res.gistId) setGhGistId(res.gistId);
      setCloudOk(true);
      setCloudMsg(
        res.gistId
          ? `تم رفع نسخة مكتبتك بنجاح إلى Gist الخاص. معرّف المزامنة للأجهزة الأخرى: ${res.gistId}`
          : 'تم رفع نسخة مكتبتك بنجاح إلى سحابتك الخاصة.'
      );
    } else {
      setCloudOk(false);
      setCloudMsg(res.error || 'تعذّر رفع النسخة.');
    }
  };

  const handleManualPull = async (provider: 'github_gist' | 'webdav') => {
    const draft = buildDraftConfig(provider);
    setCloudBusy(true);
    setCloudMsg('');
    const res = await onPullPersonalCloud(draft);
    setCloudBusy(false);
    if (res.ok) {
      setCloudOk(true);
      setCloudMsg('تمت استعادة مكتبتك من سحابتك الخاصة بنجاح.');
    } else {
      setCloudOk(false);
      setCloudMsg(res.error || 'تعذّرت استعادة النسخة.');
    }
  };

  const handleDisconnectPersonalCloud = () => {
    const empty = createEmptyPersonalCloudConfig();
    onSavePersonalCloud(empty);
    setGhToken('');
    setGhGistId('');
    setGhFilename('khizanah-library.json');
    setDavUrl('');
    setDavUser('');
    setDavPass('');
    setAutoSyncDraft(true);
    setCloudOk(true);
    setCloudMsg('تم فصل السحابة الخاصة وحذف بيانات الدخول من هذا المتصفح.');
  };

  const handleSaveCustomJson = () => {
    const check = parseAndValidateCustomCloudConfig(customJsonDraft);
    if (!check.ok) {
      setCustomJsonOk(false);
      setCustomJsonMsg(check.error);
      return;
    }
    saveCustomCloudConfig(check.config);
    setCustomJsonOk(true);
    setCustomJsonMsg('تم حفظ إعدادات سحابتك المخصصة! جارٍ إعادة تحميل التطبيق...');
    window.setTimeout(() => window.location.reload(), 650);
  };

  const handleResetCustomJson = () => {
    clearCustomCloudConfig();
    setCustomJsonDraft('');
    setCustomJsonOk(true);
    setCustomJsonMsg('تمت العودة إلى إعدادات السحابة الافتراضية! جارٍ إعادة التحميل...');
    window.setTimeout(() => window.location.reload(), 650);
  };

  const syncBadgeLabel =
    personalSyncStatus === 'syncing'
      ? 'جارٍ المزامنة...'
      : personalCloud.provider === 'github_gist'
      ? 'GitHub Gist مفعّل'
      : personalCloud.provider === 'webdav'
      ? 'WebDAV مفعّل'
      : isLocalMode
      ? 'حفظ محلي فقط'
      : 'غير مربوطة بعد';

  return (
    <section aria-label="إعدادات السحابة الخاصة والذكاء والحفظ والمزامنة">
      <div className="page-hero">
        <div>
          <h1 className="page-title">السحابة الخاصة والذكاء والحفظ والمزامنة</h1>
          <p className="page-subtitle">
            اختر حفظ مكتبتك في سحابتك الخاصة أو على جهازك مباشرة، وتحكّم في قراءة أغلفة الكتب ونمط التصنيف الافتراضي.
          </p>
        </div>
      </div>

      {/* Dedicated Personal Cloud Card */}
      <div className="card" style={{ marginBottom: 18 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            marginBottom: 8,
          }}
        >
          <h2 className="card-title" style={{ margin: 0 }}>
            <ShieldCheck size={18} color="var(--accent-primary)" />
            سحابتي الخاصة (حفظ بياناتك في سحابتك)
          </h2>
          <span className={`engine-badge ${personalCloudActive || isUsingCustomCloud ? 'ai' : ''}`}>
            {isUsingCustomCloud ? `سحابة مخصصة: ${activeCloudProjectId}` : syncBadgeLabel}
          </span>
        </div>
        <p className="card-desc">
          إذا كنت لا ترغب بحفظ مكتبتك على سحابة التطبيق الافتراضية، يمكنك التحويل إلى الوضع المحلي بالكامل وربط حسابك الشخصي في GitHub Gist أو خادم WebDAV (مثل Nextcloud / OwnCloud / Koofr / NAS)، أو إدخال إعدادات سحابتك المخصصة مباشرة. جميع مفاتيحك تُحفظ محلياً في متصفحك فقط.
        </p>

        {/* Primary Storage Engine Switch */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: 10,
            marginBottom: 16,
          }}
        >
          <button
            type="button"
            id="mode-host-cloud-btn"
            onClick={() => void onSwitchStorageMode('host_cloud')}
            disabled={!isCloudConfigured}
            style={{
              textAlign: 'right',
              padding: 12,
              borderRadius: 12,
              border:
                !isLocalMode && storageEngineMode === 'host_cloud'
                  ? '2px solid var(--accent-primary)'
                  : '1px solid var(--border-hairline)',
              background:
                !isLocalMode && storageEngineMode === 'host_cloud'
                  ? 'var(--accent-primary-soft)'
                  : 'var(--bg-subtle)',
              opacity: isCloudConfigured ? 1 : 0.6,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.9rem' }}>
              <Cloud size={16} color="var(--accent-primary)" />
              {isUsingCustomCloud
                ? `سحابتك المخصصة (${activeCloudProjectId})`
                : 'سحابة التطبيق الافتراضية'}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', marginTop: 4 }}>
              {isCloudConfigured
                ? 'مزامنة فورية عبر تسجيل الدخول بحساب Google مع عزل كامل لبياناتك.'
                : 'غير مضبوطة في هذه النسخة — استخدم الوضع المحلي أو أدخل JSON في تبويب «سحابة مخصصة».'}
            </div>
          </button>

          <button
            type="button"
            id="mode-personal-local-btn"
            onClick={() => void onSwitchStorageMode('personal_local')}
            style={{
              textAlign: 'right',
              padding: 12,
              borderRadius: 12,
              border: isLocalMode
                ? '2px solid var(--accent-primary)'
                : '1px solid var(--border-hairline)',
              background: isLocalMode ? 'var(--accent-primary-soft)' : 'var(--bg-subtle)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.9rem' }}>
              <HardDrive size={16} color="var(--accent-primary)" />
              الوضع المحلي + سحابتي الخاصة
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', marginTop: 4 }}>
              تعمل المكتبة على جهازك بالكامل دون سحابة المستضيف، مع مزامنة اختيارية إلى سحابتك أدناه.
            </div>
          </button>
        </div>

        {/* Provider Tabs */}
        <div
          style={{
            display: 'flex',
            gap: 8,
            flexWrap: 'wrap',
            marginBottom: 14,
            borderBottom: '1px solid var(--border-hairline)',
            paddingBottom: 10,
          }}
        >
          <button
            type="button"
            id="tab-personal-github"
            className={`btn btn-sm ${cloudTab === 'github_gist' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => {
              setCloudTab('github_gist');
              setCloudMsg('');
            }}
          >
            GitHub Gist خاص
          </button>
          <button
            type="button"
            id="tab-personal-webdav"
            className={`btn btn-sm ${cloudTab === 'webdav' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => {
              setCloudTab('webdav');
              setCloudMsg('');
            }}
          >
            WebDAV (Nextcloud / NAS)
          </button>
          <button
            type="button"
            id="tab-personal-custom"
            className={`btn btn-sm ${cloudTab === 'custom_json' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => {
              setCloudTab('custom_json');
              setCustomJsonMsg('');
            }}
          >
            <Database size={14} />
            سحابة مخصصة (JSON)
          </button>
        </div>

        {cloudTab === 'github_gist' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              style={{
                padding: 10,
                borderRadius: 10,
                background: 'var(--bg-subtle)',
                fontSize: '0.8rem',
                color: 'var(--ink-secondary)',
                lineHeight: 1.7,
              }}
            >
              أنشئ رمز وصول شخصي من GitHub بصلاحية <strong>gist</strong> فقط، والصقه أدناه. عند ترك «معرّف Gist» فارغاً، سيُنشئ التطبيق ملف Gist <strong>سرياً خاصاً بك</strong> تلقائياً عند أول رفع ويعرض معرّفه لإدخاله في أجهزتك الأخرى.
            </div>

            <div className="section-grid">
              <div className="form-field">
                <label className="form-label" htmlFor="gh-gist-token">
                  <KeyRound size={13} style={{ verticalAlign: 'middle', marginLeft: 4 }} />
                  رمز الوصول الشخصي (GitHub Token)
                </label>
                <input
                  id="gh-gist-token"
                  type="password"
                  className="input mono"
                  value={ghToken}
                  onChange={(e) => setGhToken(e.target.value)}
                  placeholder="ghp_... أو github_pat_..."
                  autoComplete="off"
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="gh-gist-id">
                  معرّف الـ Gist (اختياري للاستعادة والمزامنة بين الأجهزة)
                </label>
                <input
                  id="gh-gist-id"
                  type="text"
                  className="input mono"
                  value={ghGistId}
                  onChange={(e) => setGhGistId(e.target.value)}
                  placeholder="يُترك فارغاً لإنشاء Gist خاص جديد"
                  autoComplete="off"
                />
              </div>
            </div>

            <div className="form-field" style={{ maxWidth: 340 }}>
              <label className="form-label" htmlFor="gh-gist-filename">
                اسم ملف المكتبة داخل الـ Gist
              </label>
              <input
                id="gh-gist-filename"
                type="text"
                className="input mono"
                value={ghFilename}
                onChange={(e) => setGhFilename(e.target.value)}
                placeholder="khizanah-library.json"
              />
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={autoSyncDraft}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setAutoSyncDraft(checked);
                  if (personalCloud.provider === 'github_gist') {
                    onSavePersonalCloud({ ...personalCloud, autoSync: checked });
                  }
                }}
              />
              مزامنة تلقائية عند إضافة أو تعديل أي كتاب أو رف
            </label>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={cloudBusy}
                onClick={() => void handleTestAndSaveGithub()}
              >
                <RefreshCw size={14} />
                {cloudBusy ? 'جارٍ التنفيذ...' : 'اختبار وحفظ الربط'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={cloudBusy || !ghToken.trim()}
                onClick={() => void handleManualPush('github_gist')}
              >
                <CloudUpload size={14} />
                رفع الآن
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={cloudBusy || !ghToken.trim() || !ghGistId.trim()}
                onClick={() => void handleManualPull('github_gist')}
              >
                <CloudDownload size={14} />
                سحب / استعادة
              </button>
              {personalCloud.provider === 'github_gist' && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={handleDisconnectPersonalCloud}
                >
                  <Trash2 size={14} />
                  فصل الربط
                </button>
              )}
            </div>

            <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
              آخر مزامنة: <strong>{formatSyncTime(personalCloud.lastSyncedAt)}</strong>
              {personalCloud.lastSyncError ? ` — خطأ: ${personalCloud.lastSyncError}` : ''}
            </div>
          </div>
        )}

        {cloudTab === 'webdav' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              style={{
                padding: 10,
                borderRadius: 10,
                background: 'var(--bg-subtle)',
                fontSize: '0.8rem',
                color: 'var(--ink-secondary)',
                lineHeight: 1.7,
              }}
            >
              متوافق مع <strong>Nextcloud</strong> و<strong>OwnCloud</strong> و<strong>Koofr</strong> وخوادم NAS الشخصية عبر رابط HTTPS مباشر لملف <span className="mono">.json</span> داخل مجلد موجود مسبقاً.
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="webdav-url">
                رابط ملف WebDAV الكامل (HTTPS فقط)
              </label>
              <input
                id="webdav-url"
                type="url"
                className="input mono"
                value={davUrl}
                onChange={(e) => setDavUrl(e.target.value)}
                placeholder="https://cloud.example.com/remote.php/dav/files/user/khizanah-library.json"
                autoComplete="off"
              />
            </div>

            <div className="section-grid">
              <div className="form-field">
                <label className="form-label" htmlFor="webdav-user">
                  اسم المستخدم
                </label>
                <input
                  id="webdav-user"
                  type="text"
                  className="input mono"
                  value={davUser}
                  onChange={(e) => setDavUser(e.target.value)}
                  autoComplete="off"
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="webdav-pass">
                  كلمة المرور أو App Password
                </label>
                <input
                  id="webdav-pass"
                  type="password"
                  className="input mono"
                  value={davPass}
                  onChange={(e) => setDavPass(e.target.value)}
                  autoComplete="off"
                />
              </div>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={autoSyncDraft}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setAutoSyncDraft(checked);
                  if (personalCloud.provider === 'webdav') {
                    onSavePersonalCloud({ ...personalCloud, autoSync: checked });
                  }
                }}
              />
              مزامنة تلقائية عند إضافة أو تعديل أي كتاب أو رف
            </label>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={cloudBusy}
                onClick={() => void handleTestAndSaveWebDav()}
              >
                <RefreshCw size={14} />
                {cloudBusy ? 'جارٍ التنفيذ...' : 'اختبار وحفظ الربط'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={cloudBusy || !davUrl.trim().startsWith('https://')}
                onClick={() => void handleManualPush('webdav')}
              >
                <CloudUpload size={14} />
                رفع الآن
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={cloudBusy || !davUrl.trim().startsWith('https://')}
                onClick={() => void handleManualPull('webdav')}
              >
                <CloudDownload size={14} />
                سحب / استعادة
              </button>
              {personalCloud.provider === 'webdav' && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={handleDisconnectPersonalCloud}
                >
                  <Trash2 size={14} />
                  فصل الربط
                </button>
              )}
            </div>

            <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
              آخر مزامنة: <strong>{formatSyncTime(personalCloud.lastSyncedAt)}</strong>
              {personalCloud.lastSyncError ? ` — خطأ: ${personalCloud.lastSyncError}` : ''}
            </div>
          </div>
        )}

        {cloudTab === 'custom_json' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              style={{
                padding: 10,
                borderRadius: 10,
                background: 'var(--bg-subtle)',
                fontSize: '0.8rem',
                color: 'var(--ink-secondary)',
                lineHeight: 1.7,
              }}
            >
              للمستخدمين المتقدمين: إذا كان لديك مشروع سحابي خاص بك، الصق إعدادات JSON الخاصة به هنا لربط التطبيق مباشرة بمشروعك بدلاً من سحابة المستضيف. الحقول المطلوبة: <span className="mono">apiKey</span> و<span className="mono">authDomain</span> و<span className="mono">projectId</span> و<span className="mono">appId</span>. تأكد من إضافة هذا النطاق ضمن النطاقات المصرح بها في إعدادات تسجيل الدخول لمشروعك.
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="custom-cloud-json">
                إعدادات المشروع السحابي (JSON)
              </label>
              <textarea
                id="custom-cloud-json"
                className="input mono"
                rows={7}
                value={customJsonDraft}
                onChange={(e) => setCustomJsonDraft(e.target.value)}
                placeholder={'{\n  "apiKey": "...",\n  "authDomain": "...",\n  "projectId": "...",\n  "appId": "..."\n}'}
              />
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleSaveCustomJson}
              >
                تحقق وحفظ وإعادة تحميل
              </button>
              {isUsingCustomCloud && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={handleResetCustomJson}
                >
                  <Trash2 size={14} />
                  العودة إلى السحابة الافتراضية
                </button>
              )}
            </div>

            {customJsonMsg && (
              <div
                style={{
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  color: customJsonOk ? 'var(--accent-success)' : 'var(--accent-danger)',
                }}
              >
                {customJsonMsg}
              </div>
            )}
          </div>
        )}

        {cloudTab !== 'custom_json' && cloudMsg && (
          <div
            style={{
              marginTop: 10,
              fontSize: '0.84rem',
              fontWeight: 600,
              color: cloudOk ? 'var(--accent-success)' : 'var(--accent-danger)',
              wordBreak: 'break-word',
            }}
          >
            {cloudMsg}
          </div>
        )}
      </div>

      {/* Dedicated AI Cover Reader Card */}
      <div className="card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
          <h2 className="card-title" style={{ margin: 0 }}>
            <Sparkles size={18} color="var(--accent-primary)" />
            الذكاء الاصطناعي لقراءة أغلفة الكتب
          </h2>
          <span className={`engine-badge ${geminiActive ? 'ai' : ''}`}>
            {geminiActive ? 'الوضع الهجين الفائق (Gemini)' : 'المسح الآلي المدمج (مجاني)'}
          </span>
        </div>
        <p className="card-desc">
          الافتراضي هو العمل على <strong>3 طبقات خصوصية</strong>: قراءة محلية على جهازك أولاً، ثم مقابلة Google Books و Open Library، ولا تُرسل الصورة للذكاء الاصطناعي إلا عند ضغطك على «اسأل الذكاء أن يقرأ الغلاف». يمكنك إضافة مفتاح Gemini المجاني من Google AI Studio لاستخدامه عند الطلب أو مباشرة.
        </p>

        <div className="form-field" style={{ maxWidth: 640, marginBottom: 14 }}>
          <label className="form-label" htmlFor="cover-scan-strategy-select">
            أسلوب قراءة الغلاف الافتراضي
          </label>
          <select
            id="cover-scan-strategy-select"
            className="select"
            value={scanStrategy}
            onChange={(e) => {
              const next = e.target.value as CoverScanStrategy;
              saveCoverScanStrategy(next);
              setScanStrategy(next);
              setKeyStatusOk(true);
              setKeyStatusMsg(
                next === 'ai_first'
                  ? 'تم اختيار الإرسال المباشر للذكاء البصري عند التصوير (يتطلب مفتاح Gemini).'
                  : 'تم اختيار نظام الطبقات الثلاث: قراءة محلية أولاً ← الفهرسين ← الذكاء عند الطلب فقط.'
              );
            }}
          >
            <option value="layered_on_demand">
              3 طبقات (الافتراضي — أعلى خصوصية): قراءة محلية أولاً ← الفهرسين ← الذكاء عند الطلب فقط
            </option>
            <option value="ai_first">
              الذكاء البصري مباشرة عند التصوير (أسرع للكتب التراثية ذات الخطوط المزخرفة)
            </option>
          </select>
        </div>

        <div className="form-field" style={{ maxWidth: 640 }}>
          <label className="form-label" htmlFor="gemini-api-key-input">
            <KeyRound size={13} style={{ verticalAlign: 'middle', marginLeft: 5 }} />
            مفتاح Gemini API المجاني (اختياري)
          </label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              id="gemini-api-key-input"
              type="password"
              className="input mono"
              style={{ flex: 1, minWidth: 220 }}
              value={geminiKeyInput}
              onChange={(e) => setGeminiKeyInput(e.target.value)}
              placeholder="AIza..."
              autoComplete="off"
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void handleVerifyAndSaveKey()}
              disabled={verifyingKey}
            >
              {verifyingKey ? 'جارٍ التحقق...' : 'اختبار وحفظ المفتاح'}
            </button>
            {geminiActive && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={handleRemoveKey}
              >
                <Trash2 size={14} />
                حذف المفتاح
              </button>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 10, fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noopener noreferrer"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 600 }}
          >
            <ExternalLink size={13} />
            الحصول على مفتاح مجاني من Google AI Studio
          </a>
          <span>•</span>
          <span>يُحفظ المفتاح محلياً في متصفحك فقط ولا يُرفع إلى السحابة أو يُشارك مع أي مستخدم آخر.</span>
        </div>

        {keyStatusMsg && (
          <div
            style={{
              marginTop: 10,
              fontSize: '0.85rem',
              fontWeight: 600,
              color: keyStatusOk ? 'var(--accent-success)' : 'var(--accent-danger)',
            }}
          >
            {keyStatusMsg}
          </div>
        )}
      </div>

      <div className="section-grid">
        {/* Cloud Sync & Local Save Location */}
        <div className="card">
          <h2 className="card-title">
            <HardDrive size={18} />
            مكان حفظ المكتبة والمزامنة
          </h2>
          <p className="card-desc">
            يمكنك الاعتماد على المزامنة السحابية التلقائية بين أجهزتك، أو الاحتفاظ بنسخة محلية أيضاً في ملف ومجلد تختاره بنفسك.
          </p>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: 12,
              borderRadius: 10,
              background:
                isSignedIn || isLocalMode ? 'var(--accent-primary-soft)' : 'var(--bg-subtle)',
              marginBottom: 14,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Cloud size={18} color="var(--accent-primary)" />
              <div style={{ fontSize: '0.88rem' }}>
                <div style={{ fontWeight: 700 }}>
                  {isLocalMode
                    ? personalCloudActive
                      ? 'الوضع المحلي + سحابتك الخاصة مفعّلان'
                      : 'الوضع المحلي مفعّل على هذا الجهاز'
                    : isSignedIn
                    ? 'المزامنة السحابية مفعّلة'
                    : 'غير مسجّل الدخول للمزامنة'}
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
                  {isLocalMode
                    ? 'تُحفظ مكتبتك داخل المتصفح دون استخدام سحابة التطبيق الافتراضية.'
                    : isSignedIn
                    ? userEmail || 'حسابك مرتبط ومتزامن مع العمل دون إنترنت'
                    : 'سجّل الدخول بحساب Google لمزامنة مكتبتك بين أجهزتك'}
                </div>
              </div>
            </div>
            {!isLocalMode && !isSignedIn && isCloudConfigured && (
              <button type="button" className="btn btn-primary btn-sm" onClick={onSignIn}>
                تسجيل الدخول بحساب Google
              </button>
            )}
          </div>

          <div className="form-field" style={{ marginBottom: 14 }}>
            <label className="form-label">سياسة الحفظ المفضّلة</label>
            <select
              className="select"
              value={settings.storagePreference}
              onChange={(e) =>
                void onUpdateSettings({
                  storagePreference: e.target.value as StoragePreference,
                })
              }
            >
              <option value="cloud">مزامنة تلقائية + حفظ محلي للعمل دون إنترنت</option>
              <option value="cloud_and_file">مزامنة تلقائية + تحديث ملف محلي في مكان أختاره</option>
            </select>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div
              style={{
                padding: 12,
                borderRadius: 10,
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <div style={{ fontWeight: 600, fontSize: '0.86rem', marginBottom: 4 }}>
                ملف الحفظ على جهازك
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)', marginBottom: 10 }}>
                {localFileLabel || settings.localBackupLabel
                  ? `الملف المختار: ${localFileLabel || settings.localBackupLabel}`
                  : hasPicker
                  ? 'لم تختر ملفاً محلياً بعد. اختر أي مجلد أو ملف على جهازك لحفظ نسخة JSON.'
                  : 'هذا المتصفح لا يدعم اختيار مجلد مباشر — استخدم أزرار التحميل والاستيراد أدناه لحفظ نسختك في أي مكان.'}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {hasPicker && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void onChooseLocalFile()}
                  >
                    <FolderOpen size={15} />
                    اختيار مكان الحفظ على الجهاز
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={onDownloadJson}
                >
                  <Download size={15} />
                  حفظ نسخة الآن (JSON)
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={onDownloadCsv}
                >
                  <FileSpreadsheet size={15} />
                  تصدير جدول (CSV)
                </button>
              </div>
              <p style={{ margin: '8px 0 0', fontSize: '0.76rem', color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
                ملف <strong>JSON</strong> هو الأرشيف الكامل والشامل (الأغلفة والاقتباسات وقواعد التسكين). يحفظ <strong>CSV</strong> بيانات الجدول كاملة (الرف، القسم، القفل، حالة القراءة، المحقق، الطبعة، المجلدات، والصفحات) للمراجعة أو إعادة الاستيراد.
              </p>
            </div>

            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.csv"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void onImportFile(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="btn btn-brass btn-sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={15} />
                استيراد كتب من ملف (JSON / CSV) وتصنيفها آلياً
              </button>
            </div>
          </div>
        </div>

        {/* Library Defaults */}
        <div className="card">
          <h2 className="card-title">تفضيلات المكتبة والتصنيف</h2>
          <p className="card-desc">
            خصّص كيف تظهر مكتبتك وكيف تُصنّف الكتب الجديدة افتراضياً.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="form-field">
              <label className="form-label">اسم المكتبة</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  maxLength={120}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    void onUpdateSettings({
                      libraryName: nameDraft.trim() || 'مكتبتي الشخصية',
                    })
                  }
                >
                  حفظ
                </button>
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">المقصود بمكان الكتاب في مكتبتك</label>
              <select
                className="select"
                value={settings.defaultLocationMode}
                onChange={(e) =>
                  void onUpdateSettings({
                    defaultLocationMode: e.target.value as LocationMode,
                  })
                }
              >
                <option value="both">خزائن فعلية + رفوف رقمية معاً</option>
                <option value="physical">الموقع الفعلي فقط (غرفة / خزانة / رف)</option>
                <option value="virtual">رفوف رقمية حسب الموضوع فقط</option>
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">أسلوب التصنيف الافتراضي عند الإضافة</label>
              <select
                className="select"
                value={settings.defaultClassificationMode}
                onChange={(e) =>
                  void onUpdateSettings({
                    defaultClassificationMode: e.target.value as ClassificationMode,
                  })
                }
              >
                <option value="auto">تصنيف وتسكين آلي ذكي</option>
                <option value="dewey">تصنيف ديوي العشري (DDC)</option>
                <option value="manual">تصنيف يدوي مخصّص</option>
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">المظهر</label>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onToggleTheme} style={{ alignSelf: 'flex-start' }}>
                التبديل إلى {theme === 'dark' ? 'الوضع النهاري (ورق عاجي)' : 'الوضع المسائي'}
              </button>
            </div>

            <div
              style={{
                padding: 12,
                borderRadius: 10,
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: '0.9rem', marginBottom: 6 }}>
                <Smartphone size={16} />
                تثبيت «خِزَانة» كتطبيق على جهازك (PWA)
              </div>
              {canInstall ? (
                <button type="button" className="btn btn-primary btn-sm" onClick={onInstallPwa}>
                  تثبيت التطبيق الآن
                </button>
              ) : (
                <>
                  <p style={{ margin: '0 0 6px', fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                    يمكنك تثبيت التطبيق مباشرة على الشاشة الرئيسية ليعمل كالتطبيقات المثبّتة ويدعم العمل دون إنترنت.
                  </p>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setShowIosGuide(!showIosGuide)}
                  >
                    {showIosGuide ? 'إخفاء الخطوات' : 'عرض خطوات التثبيت على iPhone و Android'}
                  </button>
                  {showIosGuide && (
                    <ul style={{ margin: '6px 0 0', paddingRight: 18, fontSize: '0.82rem', color: 'var(--ink-secondary)', lineHeight: 1.8 }}>
                      <li><strong>iPhone (Safari):</strong> اضغط زر المشاركة ثم اختر «إضافة إلى الشاشة الرئيسية».</li>
                      <li><strong>Android (Chrome):</strong> اضغط قائمة النقاط الثلاث ثم اختر «تثبيت التطبيق».</li>
                    </ul>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
