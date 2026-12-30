import type { ExternalBookResult } from '../types';
import { prepareCoverForScan, type PreparedCoverScan } from '../utils/coverImage';
import { isValidIsbn10, isValidIsbn13, normalizeIsbn, toAsciiDigits } from '../utils/isbn';

const GEMINI_KEY_STORAGE = 'khizanah_gemini_api_key';
const GEMINI_MODEL_STORAGE = 'khizanah_gemini_model';
const COVER_SCAN_STRATEGY_STORAGE = 'khizanah_cover_scan_strategy';

export type CoverScanStrategy = 'layered_on_demand' | 'ai_first';

const GEMINI_VISION_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
];

const VALID_CATEGORIES = new Set([
  'quran_tafsir',
  'hadith',
  'aqeedah',
  'fiqh',
  'tazkiyah',
  'islamic',
  'history',
  'literature',
  'language',
  'self_dev',
  'philosophy',
  'social',
  'science',
  'technology',
  'arts',
  'general',
]);

const COVER_ANALYSIS_PROMPT = [
  'أنت مفهرس كتب خبير باللغتين العربية والإنجليزية، ومتخصص في قراءة الأغلفة العربية الكلاسيكية والتراثية المزخرفة بالخطوط الذهبية (الثلث والنسخ والديواني) وكذلك الأغلفة الحديثة.',
  'افحص صورة غلاف الكتاب المرفقة بدقة واستخرج ما يظهر نصياً على الغلاف فقط في كائن JSON بدون أي نص أو شرح خارجه.',
  'قواعد صارمة لمنع الاختراع:',
  '- لا تخترع أو تضف أي نبذة أو وصف من ذاكرتك؛ اجعل description "" إلا إذا كان على الغلاف نص تعريفي مطبوع فعلاً فتنقله كما هو.',
  '- أي معلومة غير ظاهرة بوضوح على الغلاف اتركها "" أو 0 (ولا تخمّن المحقق أو الطبعة أو السنة أو ISBN).',
  '- ميّز بدقة بين: title (العنوان)، author (المؤلف)، editor (المحقق أو المترجم أو الشارح إن ظهر)، publisher (دار النشر)، edition (الطبعة إن ظهرت)، volumeCount (عدد المجلدات المطبوع، أو 1 إذا لم يُذكر).',
  '- ضع تقييم ثقة مستقل لكل حقل في fieldConfidence من 0 إلى 100 (ضع 0 للحقل الفارغ).',
  'اعتمد تصنيف ديوي العشري المعرّب (مثل: 212 التفسير، 213 الحديث، 214 العقيدة، 215 الفقه، 216 أصول الفقه، 217 التزكية والرقائق، 218 السيرة النبوية، 410 اللغة العربية، 415 النحو والصرف، 811 الشعر، 813 الرواية العربية، 158 تطوير الذات، 956 التاريخ الإسلامي، 004 البرمجة).',
  'اختر categoryKey حصرياً من: quran_tafsir, hadith, aqeedah, fiqh, tazkiyah, islamic, history, literature, language, self_dev, philosophy, social, science, technology, arts, general.',
  'أعد كائن JSON بهذه المفاتيح بالضبط:',
  '{"title":"","author":"","editor":"","publisher":"","edition":"","volumeCount":1,"publishedYear":0,"isbn":"","language":"ar","categoryKey":"general","deweyCode":"","description":"","tags":[],"confidence":0,"fieldConfidence":{"title":0,"author":0,"editor":0,"publisher":0,"edition":0,"isbn":0},"reason":""}',
  'اجعل reason باللغة العربية الفصحى المختصرة، ومبنية على ما قرأته على الغلاف فقط.',
].join('\n');

export interface FieldConfidenceMap {
  title?: number;
  author?: number;
  editor?: number;
  publisher?: number;
  edition?: number;
  isbn?: number;
}

export interface AiClassificationHint {
  categoryKey?: string;
  deweyCode?: string;
  confidence?: number;
  reason?: string;
}

export interface CoverScanMergedData {
  title: string;
  author: string;
  editor?: string;
  publisher: string;
  edition?: string;
  volumeCount?: number;
  publishedYear: number;
  pageCount: number;
  isbn: string;
  description: string;
  categories: string[];
  coverUrl: string;
  language: string;
  tags: string[];
}

export interface CoverScanResult {
  engine: 'gemini' | 'ocr';
  modelUsed?: string;
  durationMs?: number;
  localConfidence?: 'high' | 'medium' | 'low';
  catalogMerged?: boolean;
  needsAiOffer?: boolean;
  merged: CoverScanMergedData;
  catalogMatches: ExternalBookResult[];
  capturedThumbUrl: string;
  officialCoverUrl: string;
  aiHint?: AiClassificationHint;
  fieldConfidence?: FieldConfidenceMap;
  rawOcrText?: string;
  fallbackNotice?: string;
}

export function getCoverScanStrategy(): CoverScanStrategy {
  try {
    const raw = window.localStorage.getItem(COVER_SCAN_STRATEGY_STORAGE);
    return raw === 'ai_first' ? 'ai_first' : 'layered_on_demand';
  } catch {
    return 'layered_on_demand';
  }
}

export function saveCoverScanStrategy(strategy: CoverScanStrategy): void {
  try {
    window.localStorage.setItem(COVER_SCAN_STRATEGY_STORAGE, strategy);
  } catch {
    // ignore
  }
}

export function getSavedGeminiKey(): string {
  try {
    return (window.localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function getSavedGeminiModel(): string {
  try {
    return (window.localStorage.getItem(GEMINI_MODEL_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

function saveGeminiModel(model: string): void {
  try {
    if (model.trim()) {
      window.localStorage.setItem(GEMINI_MODEL_STORAGE, model.trim());
    }
  } catch {
    // ignore
  }
}

export function hasGeminiKey(): boolean {
  return getSavedGeminiKey().length >= 12;
}

export function saveGeminiKey(rawKey: string): void {
  try {
    const clean = rawKey.trim();
    if (clean) {
      window.localStorage.setItem(GEMINI_KEY_STORAGE, clean);
    } else {
      window.localStorage.removeItem(GEMINI_KEY_STORAGE);
      window.localStorage.removeItem(GEMINI_MODEL_STORAGE);
    }
  } catch {
    // ignore storage quota/privacy restrictions
  }
}

export function clearGeminiKey(): void {
  try {
    window.localStorage.removeItem(GEMINI_KEY_STORAGE);
    window.localStorage.removeItem(GEMINI_MODEL_STORAGE);
  } catch {
    // ignore
  }
}

function getCandidateModels(): string[] {
  const cached = getSavedGeminiModel();
  const list = cached ? [cached, ...GEMINI_VISION_MODELS] : [...GEMINI_VISION_MODELS];
  return Array.from(new Set(list.filter(Boolean)));
}

function extractTextFromGeminiResponse(payload: unknown): string {
  const parts = (
    payload as {
      candidates?: Array<{
        content?: { parts?: Array<{ thought?: boolean; text?: string }> };
      }>;
    }
  )?.candidates?.[0]?.content?.parts;

  if (!Array.isArray(parts)) return '';

  const nonThought = parts
    .filter((p) => !p?.thought && typeof p?.text === 'string')
    .map((p) => p.text!)
    .join('\n')
    .trim();

  if (nonThought) return nonThought;

  return parts
    .map((p) => (typeof p?.text === 'string' ? p.text : ''))
    .join('\n')
    .trim();
}

function parseJsonObjectFromText(rawText: string): Record<string, unknown> {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const direct = JSON.parse(cleaned);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return direct as Record<string, unknown>;
    }
  } catch {
    // fall through to balanced brace extraction
  }

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start >= 0 && end > start) {
    const slice = cleaned.slice(start, end + 1);
    const parsed = JSON.parse(slice);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  }

  throw new Error('لم يُرجع الذكاء الاصطناعي بيانات JSON صالحة');
}

async function discoverFlashModel(apiKey: string): Promise<string | null> {
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      method: 'GET',
      headers: { 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
    };
    const excluded = /(tts|image|live|audio|embedding|cyber|robotics|transcribe|translate|omni)/i;
    const candidates = (data.models || [])
      .filter(
        (m) =>
          typeof m.name === 'string' &&
          /flash/i.test(m.name) &&
          !excluded.test(m.name) &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent')
      )
      .map((m) => m.name!.replace(/^models\//, ''));

    candidates.sort((a, b) => {
      const score = (id: string) =>
        (id.includes('3.5-flash-lite') ? 10 : 0) +
        (id.includes('3.8-flash') ? 9 : 0) +
        (id.includes('3.6-flash') ? 8 : 0) +
        (id.includes('flash-lite') ? 5 : 0) +
        (id.includes('3.') ? 4 : 0);
      return score(b) - score(a);
    });
    return candidates[0] || null;
  } catch {
    return null;
  }
}

interface GeminiAttemptResult {
  ok: boolean;
  model?: string;
  payload?: unknown;
  status?: number;
  errorCode?: 'INVALID_KEY' | 'QUOTA' | 'NETWORK' | 'UPSTREAM_ERROR';
  errorMessage?: string;
}

async function invokeGeminiGenerateDirect(
  apiKey: string,
  bodyWithoutMime: Record<string, unknown>,
  preferJsonMime: boolean,
  timeoutMs: number
): Promise<GeminiAttemptResult> {
  const models = getCandidateModels();
  let all404 = true;
  let lastStatus = 0;
  let lastMessage = '';

  const runForModel = async (model: string): Promise<GeminiAttemptResult | 'NEXT'> => {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const buildBody = (withMime: boolean) => {
      const genConfig = withMime
        ? { ...(bodyWithoutMime.generationConfig as Record<string, unknown> | undefined), responseMimeType: 'application/json' }
        : { ...(bodyWithoutMime.generationConfig as Record<string, unknown> | undefined) };
      return { ...bodyWithoutMime, generationConfig: genConfig };
    };

    try {
      let res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(buildBody(preferJsonMime)),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (res.status === 400 && preferJsonMime) {
        const errText = await res.clone().text().catch(() => '');
        if (/responseMimeType|mime/i.test(errText)) {
          res = await fetch(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify(buildBody(false)),
            signal: AbortSignal.timeout(timeoutMs),
          });
        }
      }

      if (res.ok) {
        const payload = await res.json();
        saveGeminiModel(model);
        return { ok: true, model, payload };
      }

      lastStatus = res.status;
      const errBody = await res.json().catch(() => null) as { error?: { message?: string; status?: string } } | null;
      lastMessage = String(errBody?.error?.message || errBody?.error?.status || '');

      if (res.status !== 404) all404 = false;

      if (res.status === 401 || res.status === 403 || (res.status === 400 && /API key|API_KEY_INVALID/i.test(lastMessage))) {
        return {
          ok: false,
          status: res.status,
          errorCode: 'INVALID_KEY',
          errorMessage: 'مفتاح Gemini غير صالح أو غير مفعّل في Google AI Studio.',
        };
      }

      if (res.status === 404 || res.status === 429 || res.status === 500 || res.status === 503) {
        return 'NEXT';
      }

      return {
        ok: false,
        status: res.status,
        errorCode: 'UPSTREAM_ERROR',
        errorMessage: `تعذّر تحليل الغلاف (HTTP ${res.status}).`,
      };
    } catch (err) {
      const isTimeout = err instanceof DOMException && err.name === 'TimeoutError';
      if (isTimeout) {
        lastStatus = 504;
        lastMessage = 'timeout';
        return 'NEXT';
      }
      return {
        ok: false,
        errorCode: 'NETWORK',
        errorMessage: 'تعذّر الاتصال المباشر بخدمة الذكاء الاصطناعي.',
      };
    }
  };

  for (const model of models) {
    const out = await runForModel(model);
    if (out !== 'NEXT') return out;
  }

  if (all404) {
    const discovered = await discoverFlashModel(apiKey);
    if (discovered && !models.includes(discovered)) {
      const out = await runForModel(discovered);
      if (out !== 'NEXT') return out;
    }
  }

  if (lastStatus === 429) {
    return {
      ok: false,
      status: 429,
      errorCode: 'QUOTA',
      errorMessage: 'تم بلوغ الحد المجاني المؤقت لمفتاح Gemini — انتظر لحظة وأعد المحاولة.',
    };
  }

  return {
    ok: false,
    status: lastStatus || 502,
    errorCode: 'UPSTREAM_ERROR',
    errorMessage: lastStatus
      ? `تعذّر الاتصال بنماذج Gemini المتاحة (رمز ${lastStatus}).`
      : 'تعذّر تحليل الغلاف بالذكاء حالياً.',
  };
}

export async function verifyGeminiKey(
  rawKey: string
): Promise<{ ok: boolean; model?: string; error?: string }> {
  const clean = rawKey.trim();
  if (clean.length < 12) {
    return { ok: false, error: 'يرجى إدخال مفتاح API صحيح.' };
  }

  const direct = await invokeGeminiGenerateDirect(
    clean,
    {
      contents: [{ parts: [{ text: 'أجب بكلمة ok فقط' }] }],
      generationConfig: { maxOutputTokens: 16 },
    },
    false,
    10000
  );

  if (direct.ok && direct.model) {
    return { ok: true, model: direct.model };
  }

  if (direct.errorCode === 'INVALID_KEY' || direct.errorCode === 'QUOTA') {
    return { ok: false, error: direct.errorMessage };
  }

  try {
    const res = await fetch('/api/books/verify-ai-key', {
      method: 'POST',
      headers: {
        'X-Gemini-Api-Key': clean,
      },
    });
    const data = await res.json();
    if (res.ok && data?.ok) {
      const m = String(data.model || 'gemini-3.5-flash-lite');
      saveGeminiModel(m);
      return { ok: true, model: m };
    }
    return { ok: false, error: String(data?.error || direct.errorMessage || 'المفتاح غير صالح أو غير مفعّل.') };
  } catch {
    return { ok: false, error: direct.errorMessage || 'تعذّر الاتصال بخدمة التحقق من المفتاح.' };
  }
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 4000): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function normalizeMatchText(str: string): string {
  return String(str || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function mergeExternalResults(primary: ExternalBookResult, secondary: ExternalBookResult): ExternalBookResult {
  const sourceSet = new Set<'google_books' | 'open_library'>([
    ...(Array.isArray(primary.sources)
      ? primary.sources
      : primary.source !== 'merged'
      ? [primary.source]
      : []),
    ...(Array.isArray(secondary.sources)
      ? secondary.sources
      : secondary.source !== 'merged'
      ? [secondary.source]
      : []),
  ]);
  const sources = Array.from(sourceSet);

  const catSeen = new Set<string>();
  const categories: string[] = [];
  for (const c of [...(primary.categories || []), ...(secondary.categories || [])]) {
    const clean = String(c || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (catSeen.has(key)) continue;
    catSeen.add(key);
    categories.push(clean);
    if (categories.length >= 10) break;
  }

  const pIsbn = normalizeIsbn(primary.isbn);
  const sIsbn = normalizeIsbn(secondary.isbn);

  return {
    source: sources.length > 1 ? 'merged' : sources[0] || primary.source,
    sources,
    title: primary.title || secondary.title,
    author: primary.author || secondary.author,
    publisher: primary.publisher || secondary.publisher,
    publishedYear: primary.publishedYear > 0 ? primary.publishedYear : secondary.publishedYear || 0,
    pageCount: primary.pageCount > 0 ? primary.pageCount : secondary.pageCount || 0,
    isbn: pIsbn.length === 13 ? pIsbn : sIsbn.length === 13 ? sIsbn : pIsbn || sIsbn,
    description:
      (secondary.description || '').length > (primary.description || '').length
        ? secondary.description
        : primary.description,
    categories,
    coverUrl: primary.coverUrl || secondary.coverUrl,
    language: primary.language || secondary.language,
  };
}

function dedupeMatches(items: ExternalBookResult[]): ExternalBookResult[] {
  const byIsbn = new Map<string, number>();
  const byTitleAuthor = new Map<string, number>();
  const out: ExternalBookResult[] = [];

  for (const item of items) {
    if (!item?.title) continue;
    const isbnKey = normalizeIsbn(item.isbn);
    const taKey = `${normalizeMatchText(item.title)}::${normalizeMatchText(item.author)}`;

    let idx = -1;
    if (isbnKey && byIsbn.has(isbnKey)) {
      idx = byIsbn.get(isbnKey)!;
    } else if (taKey && taKey !== '::' && byTitleAuthor.has(taKey)) {
      idx = byTitleAuthor.get(taKey)!;
    }

    if (idx >= 0) {
      const merged = mergeExternalResults(out[idx], item);
      out[idx] = merged;
      const mergedIsbn = normalizeIsbn(merged.isbn);
      if (mergedIsbn) byIsbn.set(mergedIsbn, idx);
      if (taKey && taKey !== '::') byTitleAuthor.set(taKey, idx);
    } else {
      const nextIdx = out.length;
      out.push(item);
      if (isbnKey) byIsbn.set(isbnKey, nextIdx);
      if (taKey && taKey !== '::') byTitleAuthor.set(taKey, nextIdx);
    }
  }
  return out;
}

async function enrichFromCatalog(
  title: string,
  author: string,
  isbn: string
): Promise<ExternalBookResult[]> {
  const cleanIsbn = normalizeIsbn(isbn);
  const validIsbn = isValidIsbn13(cleanIsbn) || isValidIsbn10(cleanIsbn) ? cleanIsbn : '';
  const query = [title, author].filter(Boolean).join(' ').trim();

  const [isbnPayload, searchPayload] = await Promise.all([
    validIsbn
      ? fetchJsonWithTimeout(`/api/books/isbn/${encodeURIComponent(validIsbn)}`, 4000)
      : Promise.resolve(null),
    query.length >= 2
      ? fetchJsonWithTimeout(`/api/books/search?q=${encodeURIComponent(query)}`, 4000)
      : Promise.resolve(null),
  ]);

  const isbnHit = isbnPayload?.result as ExternalBookResult | null | undefined;
  const searchHits = Array.isArray(searchPayload?.results)
    ? (searchPayload!.results as ExternalBookResult[])
    : [];

  return dedupeMatches([...(isbnHit ? [isbnHit] : []), ...searchHits]).slice(0, 6);
}

function cleanOcrText(raw: string): string {
  return String(raw || '')
    .replace(/[|¦~`^_=+<>[\]{}*\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractIsbnCandidate(text: string): string {
  const ascii = toAsciiDigits(text).replace(/[-–—\s]/g, '');
  const m13List = ascii.match(/97[89]\d{10}/g) || [];
  for (const candidate of m13List) {
    if (isValidIsbn13(candidate)) return candidate;
  }
  const m10Match = ascii.match(/(?:ISBN[:\s]*)?(\d{9}[\dXx])/gi) || [];
  for (const candidate of m10Match) {
    const clean = normalizeIsbn(candidate);
    if (isValidIsbn10(clean)) return clean;
  }
  return '';
}

function extractTitleAuthorLines(rawText: string): { title: string; author: string; query: string } {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((line) => line.replace(/[|¦~`^_=+<>[\]{}*\\•·]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 2 && /[\p{L}\p{N}]/u.test(line))
    .filter((line) => !/^(طبعة|الطبعة|دار النشر|توزيع|edition|volume|part)\b/i.test(line));

  const title = (lines[0] || '').slice(0, 120);
  const author = (lines[1] || '').slice(0, 100);
  const query = cleanOcrText(lines.slice(0, 3).join(' ')).slice(0, 120);
  return { title, author, query };
}

function isPlausibleBookText(text: string): boolean {
  const clean = String(text || '').trim();
  if (clean.length < 3) return false;
  const letters = (clean.match(/\p{L}/gu) || []).length;
  if (letters < 3 || letters / clean.length < 0.45) return false;

  const tokens = clean.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;

  const tinyTokens = tokens.filter((t) => t.replace(/[^\p{L}\p{N}]/gu, '').length <= 2).length;
  if (tokens.length >= 3 && tinyTokens / tokens.length > 0.55) {
    return false;
  }

  const arabicTokens = tokens.filter((t) => /[\u0600-\u06FF]/.test(t));
  const latinTokens = tokens.filter((t) => /[A-Za-z]/.test(t));
  if (arabicTokens.length > 0 && latinTokens.length > 0) {
    const shortLatin = latinTokens.filter((t) => t.length <= 4).length;
    if (shortLatin / latinTokens.length >= 0.5) return false;
  }

  return true;
}

function isStrongTitleMatch(guessedTitle: string, catalogTitle: string): boolean {
  const a = normalizeMatchText(guessedTitle);
  const b = normalizeMatchText(catalogTitle);
  if (!a || !b) return false;
  if (a === b || b.includes(a) || a.includes(b)) return true;
  const tokensA = a.split(' ').filter((t) => t.length >= 3);
  if (tokensA.length === 0) return false;
  const tokensB = new Set(b.split(' ').filter((t) => t.length >= 2));
  const overlap = tokensA.filter((t) => tokensB.has(t)).length;
  return overlap / tokensA.length >= 0.6;
}

// Layers 1 + 2: Local on-device OCR -> Dual-catalog matching (Google Books + Open Library merged)
// Zero image bytes leave the user's device.
export async function scanCoverOnDeviceAndCatalog(
  prepared: PreparedCoverScan,
  onProgress: (message: string, percent: number) => void
): Promise<CoverScanResult> {
  const startedAt = performance.now();
  onProgress('الطبقة 1: قراءة الغلاف محلياً على جهازك (دون إرسال الصورة)...', 20);

  const { createWorker } = await import('tesseract.js');
  const origin = window.location.origin;
  const worker = await createWorker('ara+eng', 1, {
    workerPath: `${origin}/ocr/worker/worker.min.js`,
    corePath: `${origin}/ocr/core`,
    langPath: `${origin}/tessdata`,
    workerBlobURL: false,
    logger: (m: { status?: string; progress?: number }) => {
      if (m.status === 'recognizing text') {
        const pct = Math.min(72, 32 + Math.round((m.progress || 0) * 40));
        onProgress('الطبقة 1: استخراج النص على الجهاز...', pct);
      } else if (m.status === 'loading language traineddata') {
        onProgress('تحميل قاموس القراءة العربية والإنجليزية المدمج محلياً...', 26);
      }
    },
  });

  let rawOcrText = '';
  try {
    const recognition = await worker.recognize(prepared.ocrDataUrl);
    rawOcrText = String(recognition?.data?.text || '').trim();
  } finally {
    await worker.terminate().catch(() => {});
  }

  const detectedIsbn = extractIsbnCandidate(rawOcrText);
  const guessed = extractTitleAuthorLines(rawOcrText);
  const titlePlausible = isPlausibleBookText(guessed.title);
  const authorPlausible = isPlausibleBookText(guessed.author);

  onProgress('الطبقة 2: المقابلة مع Google Books و Open Library...', 82);
  let catalogMatches: ExternalBookResult[] = [];
  if (detectedIsbn) {
    const d = await fetchJsonWithTimeout(`/api/books/isbn/${encodeURIComponent(detectedIsbn)}`, 4000);
    if (d?.result) catalogMatches.push(d.result as ExternalBookResult);
  }

  if (catalogMatches.length === 0 && titlePlausible) {
    const searchQ = authorPlausible ? `${guessed.title} ${guessed.author}` : guessed.title;
    const d = await fetchJsonWithTimeout(`/api/books/search?q=${encodeURIComponent(searchQ)}`, 4000);
    if (Array.isArray(d?.results)) {
      catalogMatches = dedupeMatches(d.results as ExternalBookResult[]).slice(0, 6);
    }
  }

  if (catalogMatches.length === 0 && titlePlausible && guessed.title.length >= 3) {
    const d = await fetchJsonWithTimeout(`/api/books/search?q=${encodeURIComponent(guessed.title)}`, 4000);
    if (Array.isArray(d?.results)) {
      catalogMatches = dedupeMatches(d.results as ExternalBookResult[]).slice(0, 6);
    }
  }

  const best = catalogMatches[0];
  onProgress('اكتمل الفحص المحلي والمقابلة بالفهرسين', 100);

  const safeTitle = best?.title || (titlePlausible ? guessed.title : '');
  const safeAuthor = best?.author || (authorPlausible ? guessed.author : '');
  const catalogMerged = Boolean(best?.source === 'merged' || (best?.sources && best.sources.length > 1));

  const isHighConfidence = Boolean(
    best && (Boolean(detectedIsbn) || (titlePlausible && isStrongTitleMatch(guessed.title, best.title)))
  );
  const localConfidence: 'high' | 'medium' | 'low' = isHighConfidence
    ? 'high'
    : safeTitle
    ? 'medium'
    : 'low';
  const needsAiOffer = localConfidence !== 'high';

  let fallbackNotice = '';
  if (localConfidence === 'high') {
    fallbackNotice = catalogMerged
      ? 'تمت القراءة محلياً ومطابقة الكتاب ودمج بياناته من Google Books و Open Library.'
      : 'تمت القراءة محلياً ومطابقة الكتاب من الفهارس — راجع البيانات قبل الإضافة.';
  } else if (localConfidence === 'medium') {
    fallbackNotice =
      'التقطت القراءة المحلية نصاً مبدئياً دون حسم مطابق في الفهرسين — يمكنك المراجعة أو الضغط على «اسأل الذكاء أن يقرأ الغلاف».';
  } else {
    fallbackNotice =
      'لم تنجح القراءة المحلية على جهازك في حسم الغلاف — يمكنك الضغط على «اسأل الذكاء أن يقرأ الغلاف» لإرسال هذه الصورة المقصوصة للتحليل.';
  }

  return {
    engine: 'ocr',
    durationMs: Math.round(performance.now() - startedAt),
    localConfidence,
    catalogMerged,
    needsAiOffer,
    merged: {
      title: safeTitle,
      author: safeAuthor,
      publisher: best?.publisher || '',
      publishedYear: best?.publishedYear || 0,
      pageCount: best?.pageCount || 0,
      isbn: best?.isbn || detectedIsbn,
      description: best?.description || '',
      categories: best?.categories || [],
      coverUrl: best?.coverUrl || '',
      language: best?.language || 'ar',
      tags: [],
    },
    catalogMatches,
    capturedThumbUrl: prepared.thumbDataUrl,
    officialCoverUrl: best?.coverUrl || '',
    rawOcrText,
    fallbackNotice,
  };
}

// Layer 3: Explicit on-demand AI Vision -> Dual-catalog matching & merge
export async function askAiToReadCover(
  prepared: PreparedCoverScan,
  onProgress: (message: string, percent: number) => void
): Promise<CoverScanResult> {
  const startedAt = performance.now();
  const apiKey = getSavedGeminiKey();
  if (apiKey.length < 12) {
    throw new Error('لم يتم إضافة مفتاح Gemini بعد. يمكنك تفعيله مجاناً من صفحة «الحفظ والمزامنة».');
  }

  onProgress('الطبقة 3: إرسال الغلاف المقصوص للذكاء الاصطناعي بطلبك...', 35);
  const direct = await invokeGeminiGenerateDirect(
    apiKey,
    {
      contents: [
        {
          parts: [
            { text: COVER_ANALYSIS_PROMPT },
            {
              inlineData: {
                mimeType: prepared.mimeType,
                data: prepared.scanBase64,
              },
            },
          ],
        },
      ],
    },
    true,
    16000
  );

  if (direct.ok && direct.payload) {
    const textPart = extractTextFromGeminiResponse(direct.payload);
    const parsed = parseJsonObjectFromText(textPart);

    const extractedTitle = String(parsed.title || '').trim().slice(0, 250);
    const extractedAuthor = String(parsed.author || '').trim().slice(0, 200);
    const extractedEditor = String(parsed.editor || '').trim().slice(0, 200);
    const extractedPublisher = String(parsed.publisher || '').trim().slice(0, 160);
    const extractedEdition = String(parsed.edition || '').trim().slice(0, 80);
    const rawVol = Number(parsed.volumeCount);
    const extractedVolumes =
      Number.isFinite(rawVol) && rawVol >= 1 ? Math.min(500, Math.round(rawVol)) : 1;
    const extractedYearRaw = Number(parsed.publishedYear);
    const extractedYear =
      extractedYearRaw >= 500 && extractedYearRaw <= 2100 ? Math.round(extractedYearRaw) : 0;
    const rawIsbn = normalizeIsbn(String(parsed.isbn || '')).slice(0, 17);
    const extractedIsbn = isValidIsbn13(rawIsbn) || isValidIsbn10(rawIsbn) ? rawIsbn : '';
    const extractedLang = String(parsed.language || 'ar').trim().slice(0, 16);
    const rawCat = String(parsed.categoryKey || 'general');
    const extractedCategory = VALID_CATEGORIES.has(rawCat) ? rawCat : 'general';
    const extractedDewey = String(parsed.deweyCode || '').trim().slice(0, 12);
    const extractedDesc = String(parsed.description || '').trim().slice(0, 1200);
    const extractedTags = Array.isArray(parsed.tags)
      ? parsed.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 6)
      : [];
    const clampConf = (v: unknown) =>
      Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
    const extractedConfidence = clampConf(parsed.confidence || 0);
    const rawFc =
      parsed.fieldConfidence && typeof parsed.fieldConfidence === 'object'
        ? (parsed.fieldConfidence as Record<string, unknown>)
        : {};
    const fieldConfidence: FieldConfidenceMap = {
      title: clampConf(rawFc.title),
      author: clampConf(rawFc.author),
      editor: clampConf(rawFc.editor),
      publisher: clampConf(rawFc.publisher),
      edition: clampConf(rawFc.edition),
      isbn: clampConf(rawFc.isbn),
    };
    const extractedReason = String(parsed.reason || 'تحليل ذكي لغلاف الكتاب').trim().slice(0, 260);

    onProgress('مقابلة نتيجة الذكاء مع Google Books و Open Library...', 82);
    const catalogMatches = await enrichFromCatalog(
      extractedTitle,
      extractedAuthor,
      extractedIsbn
    );
    const bestCatalog = catalogMatches[0] || null;
    const catalogMerged = Boolean(
      bestCatalog?.source === 'merged' || (bestCatalog?.sources && bestCatalog.sources.length > 1)
    );
    onProgress('تمت القراءة والمطابقة بنجاح!', 100);

    return {
      engine: 'gemini',
      modelUsed: direct.model,
      durationMs: Math.round(performance.now() - startedAt),
      localConfidence: 'high',
      catalogMerged,
      needsAiOffer: false,
      merged: {
        title: extractedTitle || bestCatalog?.title || '',
        author: extractedAuthor || bestCatalog?.author || '',
        editor: extractedEditor,
        publisher: extractedPublisher || bestCatalog?.publisher || '',
        edition: extractedEdition,
        volumeCount: extractedVolumes,
        publishedYear: extractedYear || bestCatalog?.publishedYear || 0,
        pageCount: bestCatalog?.pageCount || 0,
        isbn: extractedIsbn || bestCatalog?.isbn || '',
        description: extractedDesc || bestCatalog?.description || '',
        categories: bestCatalog?.categories || [],
        coverUrl: bestCatalog?.coverUrl || '',
        language: extractedLang || bestCatalog?.language || 'ar',
        tags: extractedTags,
      },
      catalogMatches,
      capturedThumbUrl: prepared.thumbDataUrl,
      officialCoverUrl: bestCatalog?.coverUrl || '',
      aiHint: {
        categoryKey: extractedCategory,
        deweyCode: extractedDewey,
        confidence: extractedConfidence,
        reason: extractedReason,
      },
      fieldConfidence,
    };
  }

  if (direct.errorCode === 'NETWORK') {
    onProgress('تحليل الغلاف عبر الخادم الاحتياطي...', 55);
    const res = await fetch('/api/books/analyze-cover', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gemini-Api-Key': apiKey,
      },
      body: JSON.stringify({
        imageBase64: prepared.scanBase64,
        mimeType: prepared.mimeType,
      }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok && data?.merged) {
      const merged = data.merged;
      const modelUsed = String(data.modelUsed || 'gemini');
      saveGeminiModel(modelUsed);
      const matches = Array.isArray(data.catalogMatches)
        ? dedupeMatches(data.catalogMatches as ExternalBookResult[])
        : [];
      const bestCatalog = matches[0] || null;
      const catalogMerged = Boolean(
        bestCatalog?.source === 'merged' || (bestCatalog?.sources && bestCatalog.sources.length > 1)
      );
      const clampConf = (v: unknown) =>
        Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
      const rawFc =
        (data.fieldConfidence || merged.fieldConfidence) &&
        typeof (data.fieldConfidence || merged.fieldConfidence) === 'object'
          ? ((data.fieldConfidence || merged.fieldConfidence) as Record<string, unknown>)
          : {};
      const fieldConfidence: FieldConfidenceMap = {
        title: clampConf(rawFc.title),
        author: clampConf(rawFc.author),
        editor: clampConf(rawFc.editor),
        publisher: clampConf(rawFc.publisher),
        edition: clampConf(rawFc.edition),
        isbn: clampConf(rawFc.isbn),
      };
      onProgress('تمت القراءة والمطابقة بنجاح!', 100);
      return {
        engine: 'gemini',
        modelUsed,
        durationMs: Math.round(performance.now() - startedAt),
        localConfidence: 'high',
        catalogMerged,
        needsAiOffer: false,
        merged: {
          title: String(merged.title || '').trim(),
          author: String(merged.author || '').trim(),
          editor: String(merged.editor || '').trim(),
          publisher: String(merged.publisher || '').trim(),
          edition: String(merged.edition || '').trim(),
          volumeCount: Math.max(1, Math.min(500, Math.round(Number(merged.volumeCount) || 1))),
          publishedYear: Number(merged.publishedYear) || 0,
          pageCount: Number(merged.pageCount) || 0,
          isbn: String(merged.isbn || '').trim(),
          description: String(merged.description || '').trim(),
          categories: Array.isArray(merged.categories) ? merged.categories : [],
          coverUrl: String(merged.coverUrl || '').trim(),
          language: String(merged.language || 'ar'),
          tags: Array.isArray(merged.tags) ? merged.tags : [],
        },
        catalogMatches: matches,
        capturedThumbUrl: prepared.thumbDataUrl,
        officialCoverUrl: String(merged.coverUrl || '').trim(),
        aiHint: {
          categoryKey: String(merged.categoryKey || ''),
          deweyCode: String(merged.deweyCode || ''),
          confidence: Number(merged.confidence) || 0,
          reason: String(merged.reason || 'تحليل ذكي لغلاف الكتاب'),
        },
        fieldConfidence,
      };
    }
    throw new Error(String(data?.error || direct.errorMessage || 'تعذّر تحليل الغلاف بالذكاء حالياً.'));
  }

  throw new Error(String(direct.errorMessage || 'تعذّر تحليل الغلاف بالذكاء حالياً.'));
}

export async function scanBookCover(
  file: File,
  onProgress: (message: string, percent: number) => void
): Promise<CoverScanResult> {
  onProgress('تحضير صورة الغلاف...', 10);
  const prepared = await prepareCoverForScan(file);
  if (getCoverScanStrategy() === 'ai_first' && hasGeminiKey()) {
    return askAiToReadCover(prepared, onProgress);
  }
  return scanCoverOnDeviceAndCatalog(prepared, onProgress);
}
