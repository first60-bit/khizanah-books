import type { ExternalBookResult } from '../types';
import { prepareCoverForScan } from '../utils/coverImage';

const GEMINI_KEY_STORAGE = 'khizanah_gemini_api_key';
const GEMINI_MODEL_STORAGE = 'khizanah_gemini_model';

const GEMINI_VISION_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
];

const VALID_CATEGORIES = new Set([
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
  'افحص صورة غلاف الكتاب المرفقة بدقة واستخرج بياناته في كائن JSON فقط بدون أي نص أو شرح خارجه.',
  'انتبه للتمييز الصحيح بين: عنوان الكتاب الرئيسي، واسم المؤلف، والمحقق/المترجم (لا تخلط بينه وبين المؤلف)، واسم دار النشر (عادة في الأسفل).',
  'اعتمد تصنيف ديوي العشري المعرّب (مثل: 212 التفسير، 213 الحديث، 214 العقيدة، 215 الفقه، 216 أصول الفقه، 217 التزكية والرقائق، 218 السيرة النبوية، 410 اللغة العربية، 413 المعاجم، 811 الشعر، 813 الرواية العربية، 158 تطوير الذات، 956 التاريخ الإسلامي، 004 البرمجة).',
  'اختر categoryKey حصرياً من: islamic, history, literature, language, self_dev, philosophy, social, science, technology, arts, general.',
  'أعد كائن JSON بهذه المفاتيح بالضبط:',
  '{"title":"","author":"","publisher":"","publishedYear":0,"isbn":"","language":"ar","categoryKey":"general","deweyCode":"","description":"","tags":[],"confidence":90,"reason":""}',
  'اجعل description و reason باللغة العربية الفصحى المختصرة. إذا كان الكتاب تراثياً أو معروفاً يمكنك إضافة نبذة موجزة ودقيقة عنه بناءً على العنوان والمؤلف الظاهرين على الغلاف. إن لم تتوفر معلومة نصية ضع "" أو 0.',
].join('\n');

export interface AiClassificationHint {
  categoryKey?: string;
  deweyCode?: string;
  confidence?: number;
  reason?: string;
}

export interface CoverScanMergedData {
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
  tags: string[];
}

export interface CoverScanResult {
  engine: 'gemini' | 'ocr';
  modelUsed?: string;
  durationMs?: number;
  merged: CoverScanMergedData;
  catalogMatches: ExternalBookResult[];
  capturedThumbUrl: string;
  officialCoverUrl: string;
  aiHint?: AiClassificationHint;
  rawOcrText?: string;
  fallbackNotice?: string;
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

    // Prefer lite/3.x models first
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

      // Retry once without responseMimeType if a model rejected JSON MIME config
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
      // Network/CORS/timeout error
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

  // Dynamic model discovery fallback if all hardcoded names returned 404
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

  // Real inference test directly from browser first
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

  // Fallback to server verification endpoint on network/CORS issue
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

async function fetchJsonWithTimeout(url: string, timeoutMs = 3000): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function dedupeMatches(items: ExternalBookResult[]): ExternalBookResult[] {
  const seen = new Set<string>();
  const out: ExternalBookResult[] = [];
  for (const item of items) {
    if (!item?.title) continue;
    const key = (item.isbn || `${item.title.toLowerCase()}::${item.author.toLowerCase()}`).trim();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

async function enrichFromCatalog(
  title: string,
  author: string,
  isbn: string
): Promise<ExternalBookResult[]> {
  const cleanIsbn = String(isbn || '').replace(/[^0-9Xx]/g, '');
  const query = [title, author].filter(Boolean).join(' ').trim();

  const [isbnPayload, searchPayload] = await Promise.all([
    cleanIsbn.length >= 10
      ? fetchJsonWithTimeout(`/api/books/isbn/${encodeURIComponent(cleanIsbn)}`, 3000)
      : Promise.resolve(null),
    query.length >= 2
      ? fetchJsonWithTimeout(`/api/books/search?q=${encodeURIComponent(query)}`, 3000)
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
  const compact = String(text || '').replace(/[-–—\s]/g, '');
  const m13 = compact.match(/97[89]\d{10}/);
  if (m13) return m13[0];
  const m10 = compact.match(/(?:ISBN[:\s]*)?(\d{9}[\dXx])/i);
  if (m10) return m10[1];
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

  // Reject heavily fragmented tiny tokens like "US SY 1 انان لل از او الاي"
  const tinyTokens = tokens.filter((t) => t.replace(/[^\p{L}\p{N}]/gu, '').length <= 2).length;
  if (tokens.length >= 3 && tinyTokens / tokens.length > 0.55) {
    return false;
  }

  // Reject mixed broken Latin+Arabic noise common on gold ornate Arabic calligraphy
  const arabicTokens = tokens.filter((t) => /[\u0600-\u06FF]/.test(t));
  const latinTokens = tokens.filter((t) => /[A-Za-z]/.test(t));
  if (arabicTokens.length > 0 && latinTokens.length > 0) {
    const shortLatin = latinTokens.filter((t) => t.length <= 4).length;
    if (shortLatin / latinTokens.length >= 0.5) return false;
  }

  return true;
}

export async function scanBookCover(
  file: File,
  onProgress: (message: string, percent: number) => void
): Promise<CoverScanResult> {
  const startedAt = performance.now();
  onProgress('تحضير صورة الغلاف بدقة عالية...', 12);
  const prepared = await prepareCoverForScan(file);
  const apiKey = getSavedGeminiKey();
  let fallbackNotice = '';

  // Path A: Direct Browser-to-Gemini Vision AI (fastest, zero Frankfurt hop, key stays on device)
  if (apiKey.length >= 12) {
    onProgress('قراءة الغلاف وتحليله بالذكاء الاصطناعي...', 38);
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
      try {
        const textPart = extractTextFromGeminiResponse(direct.payload);
        const parsed = parseJsonObjectFromText(textPart);

        const extractedTitle = String(parsed.title || '').trim().slice(0, 250);
        const extractedAuthor = String(parsed.author || '').trim().slice(0, 200);
        const extractedPublisher = String(parsed.publisher || '').trim().slice(0, 160);
        const extractedYearRaw = Number(parsed.publishedYear);
        const extractedYear =
          extractedYearRaw >= 500 && extractedYearRaw <= 2100 ? Math.round(extractedYearRaw) : 0;
        const extractedIsbn = String(parsed.isbn || '').replace(/[^0-9Xx]/g, '').slice(0, 17);
        const extractedLang = String(parsed.language || 'ar').trim().slice(0, 16);
        const rawCat = String(parsed.categoryKey || 'general');
        const extractedCategory = VALID_CATEGORIES.has(rawCat) ? rawCat : 'general';
        const extractedDewey = String(parsed.deweyCode || '').trim().slice(0, 12);
        const extractedDesc = String(parsed.description || '').trim().slice(0, 1200);
        const extractedTags = Array.isArray(parsed.tags)
          ? parsed.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 6)
          : [];
        const extractedConfidence = Math.max(
          0,
          Math.min(100, Math.round(Number(parsed.confidence) || 90))
        );
        const extractedReason = String(parsed.reason || 'تحليل ذكي لغلاف الكتاب').trim().slice(0, 260);

        onProgress('إكمال التفاصيل من قواعد الكتب...', 80);
        const catalogMatches = await enrichFromCatalog(
          extractedTitle,
          extractedAuthor,
          extractedIsbn
        );
        const bestCatalog = catalogMatches[0] || null;
        onProgress('تمت قراءة الغلاف وتحديد الرف بنجاح!', 100);

        return {
          engine: 'gemini',
          modelUsed: direct.model,
          durationMs: Math.round(performance.now() - startedAt),
          merged: {
            title: extractedTitle || bestCatalog?.title || '',
            author: extractedAuthor || bestCatalog?.author || '',
            publisher: extractedPublisher || bestCatalog?.publisher || '',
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
        };
      } catch {
        fallbackNotice = 'تعذّر تنسيق استجابة الذكاء الاصطناعي — تمت المحاولة بالمسح المدمج.';
      }
    } else if (direct.errorCode === 'NETWORK') {
      // Server relay fallback only when direct browser call couldn't reach network/CORS
      try {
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
          onProgress('تمت قراءة الغلاف وتحديد الرف بنجاح!', 100);
          return {
            engine: 'gemini',
            modelUsed,
            durationMs: Math.round(performance.now() - startedAt),
            merged: {
              title: String(merged.title || '').trim(),
              author: String(merged.author || '').trim(),
              publisher: String(merged.publisher || '').trim(),
              publishedYear: Number(merged.publishedYear) || 0,
              pageCount: Number(merged.pageCount) || 0,
              isbn: String(merged.isbn || '').trim(),
              description: String(merged.description || '').trim(),
              categories: Array.isArray(merged.categories) ? merged.categories : [],
              coverUrl: String(merged.coverUrl || '').trim(),
              language: String(merged.language || 'ar'),
              tags: Array.isArray(merged.tags) ? merged.tags : [],
            },
            catalogMatches: Array.isArray(data.catalogMatches) ? data.catalogMatches : [],
            capturedThumbUrl: prepared.thumbDataUrl,
            officialCoverUrl: String(merged.coverUrl || '').trim(),
            aiHint: {
              categoryKey: String(merged.categoryKey || ''),
              deweyCode: String(merged.deweyCode || ''),
              confidence: Number(merged.confidence) || 90,
              reason: String(merged.reason || 'تحليل ذكي لغلاف الكتاب'),
            },
          };
        }
        fallbackNotice = String(data?.error || direct.errorMessage || 'تعذّر تحليل الغلاف بالذكاء حالياً.');
      } catch {
        fallbackNotice = direct.errorMessage || 'تعذّر الاتصال بخدمة الذكاء البصري.';
      }
    } else {
      fallbackNotice = String(direct.errorMessage || 'تعذّر تحليل الغلاف بالذكاء حالياً.');
    }
  }

  // Path B: Built-in zero-key Arabic+English OCR + online catalog enrichment
  onProgress(
    fallbackNotice
      ? 'جارٍ المحاولة بالمسح الآلي المدمج...'
      : 'تشغيل محرّك قراءة الأغلفة المدمج (عربي/إنجليزي)...',
    30
  );

  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('ara+eng', 1, {
    logger: (m: { status?: string; progress?: number }) => {
      if (m.status === 'recognizing text') {
        const pct = Math.min(82, 42 + Math.round((m.progress || 0) * 40));
        onProgress('استخراج النص من الغلاف...', pct);
      } else if (m.status === 'loading language traineddata') {
        onProgress('تحميل قاموس القراءة العربية والإنجليزية (لأول مرة فقط)...', 35);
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

  onProgress('البحث في قواعد الكتب...', 88);
  let catalogMatches: ExternalBookResult[] = [];
  if (detectedIsbn.length >= 10) {
    const d = await fetchJsonWithTimeout(`/api/books/isbn/${encodeURIComponent(detectedIsbn)}`, 3200);
    if (d?.result) catalogMatches.push(d.result as ExternalBookResult);
  }

  if (catalogMatches.length === 0 && titlePlausible) {
    const searchQ = authorPlausible ? `${guessed.title} ${guessed.author}` : guessed.title;
    const d = await fetchJsonWithTimeout(`/api/books/search?q=${encodeURIComponent(searchQ)}`, 3200);
    if (Array.isArray(d?.results)) {
      catalogMatches = (d.results as ExternalBookResult[]).slice(0, 6);
    }
  }

  if (catalogMatches.length === 0 && titlePlausible && guessed.title.length >= 3) {
    const d = await fetchJsonWithTimeout(`/api/books/search?q=${encodeURIComponent(guessed.title)}`, 3200);
    if (Array.isArray(d?.results)) {
      catalogMatches = (d.results as ExternalBookResult[]).slice(0, 6);
    }
  }

  const best = catalogMatches[0];
  onProgress('اكتمل الفحص', 100);

  const safeTitle = best?.title || (titlePlausible ? guessed.title : '');
  const safeAuthor = best?.author || (authorPlausible ? guessed.author : '');

  let finalNotice = fallbackNotice;
  if (!safeTitle && !safeAuthor) {
    finalNotice = fallbackNotice
      ? `${fallbackNotice} كما تعذّرت قراءة الخط المزخرف بالمسح المدمج — جرّب إضاءة أوضح أو تحقق من مفتاح Gemini في الإعدادات.`
      : 'الأغلفة التراثية ذات الخطوط المزخرفة يصعب قراءتها بالمسح المدمج — فعّل مفتاح Gemini المجاني من «الحفظ والمزامنة» لقراءة دقيقة وفورية.';
  }

  return {
    engine: 'ocr',
    durationMs: Math.round(performance.now() - startedAt),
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
    fallbackNotice: finalNotice || undefined,
  };
}
