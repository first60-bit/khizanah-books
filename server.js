import express from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, 'dist');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '4mb' }));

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

const VALID_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const GEMINI_VISION_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
];

function toHttpsUrl(url) {
  if (!url || typeof url !== 'string') return '';
  if (url.startsWith('http://')) return `https://${url.slice(7)}`;
  if (url.startsWith('https://')) return url;
  return '';
}

const ARABIC_INDIC_MAP = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};

function toAsciiDigits(raw) {
  return String(raw || '').replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_INDIC_MAP[ch] ?? ch);
}

function normalizeIsbn(raw) {
  return toAsciiDigits(raw)
    .toUpperCase()
    .replace(/ISBN(?:[-\s:]*(?:10|13))?/g, '')
    .replace(/[^0-9X]/g, '')
    .slice(0, 17);
}

function isValidIsbn10(raw) {
  const isbn = normalizeIsbn(raw);
  if (!/^\d{9}[\dX]$/.test(isbn)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i += 1) {
    const ch = isbn[i];
    sum += (ch === 'X' ? 10 : Number(ch)) * (10 - i);
  }
  return sum % 11 === 0;
}

function isValidIsbn13(raw) {
  const isbn = normalizeIsbn(raw);
  if (!/^(?:978|979)\d{10}$/.test(isbn)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(isbn[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return (10 - (sum % 10)) % 10 === Number(isbn[12]);
}

function isValidIsbn(raw) {
  return isValidIsbn10(raw) || isValidIsbn13(raw);
}

function normalizeMatchText(str) {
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

function hasArabicText(str) {
  return /[\u0600-\u06FF]/.test(String(str || ''));
}

function mergeCategories(listA, listB) {
  const seen = new Set();
  const out = [];
  for (const raw of [...(Array.isArray(listA) ? listA : []), ...(Array.isArray(listB) ? listB : [])]) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 10) break;
  }
  return out;
}

function mergeExternalBooks(primary, secondary) {
  if (!secondary) return primary;
  const sourcesSet = new Set([
    ...(Array.isArray(primary.sources) ? primary.sources : primary.source && primary.source !== 'merged' ? [primary.source] : []),
    ...(Array.isArray(secondary.sources) ? secondary.sources : secondary.source && secondary.source !== 'merged' ? [secondary.source] : []),
  ]);
  const sources = Array.from(sourcesSet);

  const primaryTitle = String(primary.title || '').trim();
  const secondaryTitle = String(secondary.title || '').trim();
  const title =
    primaryTitle && secondaryTitle && !hasArabicText(primaryTitle) && hasArabicText(secondaryTitle)
      ? secondaryTitle
      : primaryTitle || secondaryTitle;

  const pIsbn = normalizeIsbn(primary.isbn);
  const sIsbn = normalizeIsbn(secondary.isbn);
  const isbn =
    pIsbn.length === 13
      ? pIsbn
      : sIsbn.length === 13
      ? sIsbn
      : pIsbn || sIsbn || String(primary.isbn || secondary.isbn || '').trim();

  const pDesc = String(primary.description || '').trim();
  const sDesc = String(secondary.description || '').trim();
  const description = (sDesc.length > pDesc.length ? sDesc : pDesc).slice(0, 1200);

  return {
    source: sources.length > 1 ? 'merged' : sources[0] || primary.source || 'google_books',
    sources,
    title,
    author: String(primary.author || '').trim() || String(secondary.author || '').trim(),
    publisher: String(primary.publisher || '').trim() || String(secondary.publisher || '').trim(),
    publishedYear: Number(primary.publishedYear) > 0 ? Number(primary.publishedYear) : Number(secondary.publishedYear) || 0,
    pageCount: Number(primary.pageCount) > 0 ? Number(primary.pageCount) : Number(secondary.pageCount) || 0,
    isbn,
    description,
    categories: mergeCategories(primary.categories, secondary.categories),
    coverUrl: String(primary.coverUrl || '').trim() || String(secondary.coverUrl || '').trim(),
    language: String(primary.language || '').trim() || String(secondary.language || '').trim(),
  };
}

function normalizeGoogleBook(item) {
  const info = item?.volumeInfo || {};
  const identifiers = Array.isArray(info.industryIdentifiers) ? info.industryIdentifiers : [];
  const isbn13 = identifiers.find((x) => x.type === 'ISBN_13')?.identifier;
  const isbn10 = identifiers.find((x) => x.type === 'ISBN_10')?.identifier;
  const rawDate = String(info.publishedDate || '');
  const yearMatch = rawDate.match(/\d{4}/);
  const cover = toHttpsUrl(
    info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail || ''
  );

  return {
    source: 'google_books',
    sources: ['google_books'],
    title: String(info.title || '').trim(),
    author: Array.isArray(info.authors) ? info.authors.join('، ').trim() : '',
    publisher: String(info.publisher || '').trim(),
    publishedYear: yearMatch ? Number(yearMatch[0]) : 0,
    pageCount: Number(info.pageCount) > 0 ? Number(info.pageCount) : 0,
    isbn: String(isbn13 || isbn10 || '').trim(),
    description: String(info.description || '').replace(/<[^>]+>/g, '').trim().slice(0, 1200),
    categories: Array.isArray(info.categories) ? info.categories.map(String).slice(0, 6) : [],
    coverUrl: cover,
    language: String(info.language || '').trim(),
  };
}

function normalizeOpenLibraryDoc(doc) {
  const isbnList = Array.isArray(doc?.isbn) ? doc.isbn : [];
  const coverId = doc?.cover_i;
  const coverUrl = coverId ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : '';
  const subjects = Array.isArray(doc?.subject) ? doc.subject.map(String).slice(0, 6) : [];
  const languages = Array.isArray(doc?.language) ? doc.language : [];

  return {
    source: 'open_library',
    sources: ['open_library'],
    title: String(doc?.title || '').trim(),
    author: Array.isArray(doc?.author_name) ? doc.author_name.slice(0, 3).join('، ').trim() : '',
    publisher: Array.isArray(doc?.publisher) ? String(doc.publisher[0] || '').trim() : '',
    publishedYear: Number(doc?.first_publish_year) > 0 ? Number(doc.first_publish_year) : 0,
    pageCount: Number(doc?.number_of_pages_median) > 0 ? Number(doc.number_of_pages_median) : 0,
    isbn: String(isbnList.find((x) => x.length === 13) || isbnList[0] || '').trim(),
    description: '',
    categories: subjects,
    coverUrl,
    language: languages[0] === 'ara' ? 'ar' : String(languages[0] || ''),
  };
}

function dedupeResults(items) {
  const byIsbn = new Map();
  const byTitleAuthor = new Map();
  const output = [];

  for (const item of items) {
    if (!item?.title) continue;
    const isbnKey = normalizeIsbn(item.isbn);
    const taKey = `${normalizeMatchText(item.title)}::${normalizeMatchText(item.author)}`;

    let existingIdx = -1;
    if (isbnKey && byIsbn.has(isbnKey)) {
      existingIdx = byIsbn.get(isbnKey);
    } else if (taKey && taKey !== '::' && byTitleAuthor.has(taKey)) {
      existingIdx = byTitleAuthor.get(taKey);
    }

    if (existingIdx >= 0) {
      const merged = mergeExternalBooks(output[existingIdx], item);
      output[existingIdx] = merged;
      const mergedIsbn = normalizeIsbn(merged.isbn);
      if (mergedIsbn) byIsbn.set(mergedIsbn, existingIdx);
      if (taKey && taKey !== '::') byTitleAuthor.set(taKey, existingIdx);
    } else {
      const idx = output.length;
      output.push(item);
      if (isbnKey) byIsbn.set(isbnKey, idx);
      if (taKey && taKey !== '::') byTitleAuthor.set(taKey, idx);
    }
  }
  return output;
}

async function fetchJsonWithTimeout(url, timeoutMs = 4000) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      Accept: 'application/json',
      'User-Agent': 'KhizanahSmartLibrary/2.3',
    },
  });
  if (!res.ok) return null;
  return res.json();
}

async function searchExternalCatalog(query) {
  const trimmed = String(query || '').trim().slice(0, 180);
  if (trimmed.length < 2) return [];
  const encoded = encodeURIComponent(trimmed);
  const [googleData, openLibData] = await Promise.all([
    fetchJsonWithTimeout(`https://www.googleapis.com/books/v1/volumes?q=${encoded}&maxResults=8`, 3500).catch(() => null),
    fetchJsonWithTimeout(`https://openlibrary.org/search.json?q=${encoded}&limit=6&fields=title,author_name,publisher,first_publish_year,number_of_pages_median,isbn,cover_i,subject,language`, 3500).catch(() => null),
  ]);
  const googleItems = Array.isArray(googleData?.items) ? googleData.items.map(normalizeGoogleBook) : [];
  const openLibItems = Array.isArray(openLibData?.docs) ? openLibData.docs.map(normalizeOpenLibraryDoc) : [];
  return dedupeResults([...googleItems, ...openLibItems]).slice(0, 12);
}

async function lookupExternalByIsbn(rawIsbnInput) {
  const rawIsbn = normalizeIsbn(rawIsbnInput);
  if (!isValidIsbn(rawIsbn)) return null;

  const [googleData, openLibData] = await Promise.all([
    fetchJsonWithTimeout(`https://www.googleapis.com/books/v1/volumes?q=isbn:${rawIsbn}&maxResults=3`, 3500).catch(() => null),
    fetchJsonWithTimeout(`https://openlibrary.org/api/books?bibkeys=ISBN:${rawIsbn}&format=json&jscmd=data`, 3500).catch(() => null),
  ]);

  const googleItem =
    Array.isArray(googleData?.items) && googleData.items.length > 0
      ? normalizeGoogleBook(googleData.items[0])
      : null;

  const olEntry = openLibData?.[`ISBN:${rawIsbn}`];
  const olItem =
    olEntry && olEntry.title
      ? (() => {
          const publishDate = String(olEntry.publish_date || '');
          const yearMatch = publishDate.match(/\d{4}/);
          return {
            source: 'open_library',
            sources: ['open_library'],
            title: String(olEntry.title || '').trim(),
            author: Array.isArray(olEntry.authors)
              ? olEntry.authors.map((a) => a.name).filter(Boolean).join('، ')
              : '',
            publisher: Array.isArray(olEntry.publishers) ? String(olEntry.publishers[0]?.name || '') : '',
            publishedYear: yearMatch ? Number(yearMatch[0]) : 0,
            pageCount: Number(olEntry.number_of_pages) > 0 ? Number(olEntry.number_of_pages) : 0,
            isbn: rawIsbn,
            description: '',
            categories: Array.isArray(olEntry.subjects)
              ? olEntry.subjects.map((s) => s.name).filter(Boolean).slice(0, 6)
              : [],
            coverUrl: toHttpsUrl(olEntry.cover?.medium || olEntry.cover?.small || ''),
            language: '',
          };
        })()
      : null;

  if (googleItem?.title && olItem?.title) {
    const merged = mergeExternalBooks(googleItem, olItem);
    return { ...merged, isbn: merged.isbn || rawIsbn };
  }
  if (googleItem?.title) {
    return { ...googleItem, isbn: googleItem.isbn || rawIsbn };
  }
  if (olItem?.title) {
    return { ...olItem, isbn: olItem.isbn || rawIsbn };
  }
  return null;
}

function extractTextFromGeminiPayload(payload) {
  const parts = payload?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  const nonThought = parts
    .filter((p) => !p?.thought && typeof p?.text === 'string')
    .map((p) => p.text)
    .join('\n')
    .trim();
  if (nonThought) return nonThought;
  return parts
    .map((p) => (typeof p?.text === 'string' ? p.text : ''))
    .join('\n')
    .trim();
}

function parseJsonFromGeminiText(rawText) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch {
    // extract outermost object
  }
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start >= 0 && end > start) {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  }
  throw new Error('Invalid JSON response from Gemini');
}

async function discoverFlashModel(apiKey) {
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      method: 'GET',
      headers: { 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const excluded = /(tts|image|live|audio|embedding|cyber|robotics|transcribe|translate|omni)/i;
    const candidates = (Array.isArray(data?.models) ? data.models : [])
      .filter(
        (m) =>
          typeof m?.name === 'string' &&
          /flash/i.test(m.name) &&
          !excluded.test(m.name) &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent')
      )
      .map((m) => m.name.replace(/^models\//, ''));

    candidates.sort((a, b) => {
      const score = (id) =>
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

async function runGeminiCascade(apiKey, bodyBase, preferJsonMime, timeoutMs = 16000) {
  let all404 = true;
  let lastStatus = 0;
  let lastCode = '';

  const attemptModel = async (model) => {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const makeBody = (withMime) => ({
      ...bodyBase,
      generationConfig: {
        ...(bodyBase.generationConfig || {}),
        ...(withMime ? { responseMimeType: 'application/json' } : {}),
      },
    });

    let res = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(makeBody(preferJsonMime)),
    });

    if (res.status === 400 && preferJsonMime) {
      const txt = await res.clone().text().catch(() => '');
      if (/responseMimeType|mime/i.test(txt)) {
        res = await fetch(url, {
          method: 'POST',
          signal: AbortSignal.timeout(timeoutMs),
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(makeBody(false)),
        });
      }
    }

    if (res.ok) {
      const payload = await res.json();
      return { ok: true, model, payload };
    }

    lastStatus = res.status;
    const errJson = await res.json().catch(() => null);
    lastCode = String(errJson?.error?.status || '');
    const shortMsg = String(errJson?.error?.message || '').slice(0, 120);
    console.warn(`[gemini] model=${model} status=${res.status} code=${lastCode}`);

    if (res.status !== 404) all404 = false;

    if (res.status === 401 || res.status === 403 || (res.status === 400 && /API key|API_KEY_INVALID/i.test(shortMsg))) {
      return {
        ok: false,
        status: 401,
        code: 'INVALID_KEY',
        error: 'مفتاح Gemini غير صالح أو غير مفعّل في Google AI Studio.',
      };
    }

    if (res.status === 404 || res.status === 429 || res.status === 500 || res.status === 503) {
      return 'NEXT';
    }

    return {
      ok: false,
      status: res.status,
      code: 'UPSTREAM_ERROR',
      error: `تعذّر تحليل الغلاف بالذكاء حالياً (رمز ${res.status}).`,
    };
  };

  for (const model of GEMINI_VISION_MODELS) {
    try {
      const result = await attemptModel(model);
      if (result !== 'NEXT') return result;
    } catch {
      lastStatus = 504;
      all404 = false;
    }
  }

  if (all404) {
    const discovered = await discoverFlashModel(apiKey);
    if (discovered && !GEMINI_VISION_MODELS.includes(discovered)) {
      try {
        const result = await attemptModel(discovered);
        if (result !== 'NEXT') return result;
      } catch {
        lastStatus = 504;
      }
    }
  }

  if (lastStatus === 429) {
    return {
      ok: false,
      status: 429,
      code: 'QUOTA',
      error: 'تم بلوغ الحد المجاني المؤقت لمفتاح Gemini — انتظر لحظة وأعد المحاولة.',
    };
  }

  return {
    ok: false,
    status: lastStatus || 502,
    code: 'UPSTREAM_ERROR',
    error: lastStatus
      ? `تعذّر الاتصال بنماذج Gemini المتاحة (رمز ${lastStatus}).`
      : 'تعذّر تحليل الغلاف بالذكاء حالياً.',
  };
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/books/search', async (req, res) => {
  const query = String(req.query.q || '').trim().slice(0, 180);
  if (query.length < 2) {
    return res.json({ results: [] });
  }
  const results = await searchExternalCatalog(query);
  res.json({ results });
});

app.get('/api/books/isbn/:isbn', async (req, res) => {
  const rawIsbn = normalizeIsbn(req.params.isbn);
  if (!isValidIsbn(rawIsbn)) {
    return res.status(400).json({ result: null, error: 'رقم ISBN غير صالح (خطأ في خانة التحقق).' });
  }
  const result = await lookupExternalByIsbn(rawIsbn);
  return res.json({ result });
});

app.post('/api/books/verify-ai-key', async (req, res) => {
  const apiKey = String(req.get('x-gemini-api-key') || '').trim();
  if (!apiKey || apiKey.length < 12) {
    return res.status(400).json({ ok: false, error: 'يرجى إدخال مفتاح API صالح.' });
  }

  const out = await runGeminiCascade(
    apiKey,
    {
      contents: [{ parts: [{ text: 'أجب بكلمة ok فقط' }] }],
      generationConfig: { maxOutputTokens: 16 },
    },
    false,
    10000
  );

  if (out.ok) {
    return res.json({ ok: true, model: out.model });
  }
  return res.status(out.status || 502).json({
    ok: false,
    error: out.error || 'تعذّر التحقق من المفتاح حالياً، حاول مرة أخرى.',
  });
});

app.post('/api/books/analyze-cover', async (req, res) => {
  const apiKey = String(req.get('x-gemini-api-key') || '').trim();
  if (!apiKey || apiKey.length < 12) {
    return res.status(400).json({
      ok: false,
      code: 'INVALID_KEY',
      error: 'مفتاح الذكاء الاصطناعي غير موجود.',
    });
  }

  const imageBase64 = String(req.body?.imageBase64 || '').trim();
  const mimeType = String(req.body?.mimeType || 'image/jpeg').trim();

  if (!imageBase64 || imageBase64.length > 2_500_000 || !VALID_IMAGE_TYPES.has(mimeType)) {
    return res.status(400).json({
      ok: false,
      code: 'INVALID_IMAGE',
      error: 'صورة الغلاف غير صالحة أو كبيرة جداً.',
    });
  }

  const prompt = [
    'أنت مفهرس كتب خبير باللغتين العربية والإنجليزية، ومتخصص في قراءة الأغلفة العربية الكلاسيكية والتراثية المزخرفة بالخطوط الذهبية وكذلك الحديثة.',
    'افحص صورة غلاف الكتاب المرفقة بدقة واستخرج ما يظهر نصياً على الغلاف فقط في كائن JSON بدون أي نص إضافي.',
    'قواعد صارمة لمنع الاختراع:',
    '- لا تخترع أو تضف أي نبذة أو وصف من ذاكرتك؛ اجعل description "" إلا إذا كان على الغلاف نص تعريفي مطبوع فعلاً.',
    '- أي معلومة غير ظاهرة بوضوح على الغلاف اتركها "" أو 0 (ولا تخمّن المحقق أو الطبعة أو السنة أو ISBN).',
    '- ميّز بدقة بين title (العنوان) وauthor (المؤلف) وeditor (المحقق/المترجم/الشارح إن ظهر) وpublisher (دار النشر) وedition (الطبعة) وvolumeCount (عدد المجلدات المطبوع، أو 1 إن لم يُذكر).',
    '- ضع تقييم ثقة مستقل لكل حقل في fieldConfidence من 0 إلى 100 (ضع 0 للحقل الفارغ).',
    'اعتمد نظام ديوي العشري المعرّب (مثل 212 التفسير، 213 الحديث، 214 العقيدة، 215 الفقه، 216 أصول الفقه، 217 التزكية، 218 السيرة، 410 اللغة العربية، 415 النحو والصرف، 811 الشعر، 813 الرواية العربية، 158 تطوير الذات، 956 التاريخ الإسلامي، 004 البرمجة).',
    'اختر categoryKey من هذه القائمة الحصرية فقط: quran_tafsir, hadith, aqeedah, fiqh, tazkiyah, islamic, history, literature, language, self_dev, philosophy, social, science, technology, arts, general.',
    'أعد JSON بهذه المفاتيح بالضبط:',
    '{"title":"","author":"","editor":"","publisher":"","edition":"","volumeCount":1,"publishedYear":0,"isbn":"","language":"ar","categoryKey":"general","deweyCode":"","description":"","tags":[],"confidence":0,"fieldConfidence":{"title":0,"author":0,"editor":0,"publisher":0,"edition":0,"isbn":0},"reason":""}',
    'اجعل reason باللغة العربية الفصحى المختصرة ومبنية على ما يظهر على الغلاف فقط.',
  ].join('\n');

  const out = await runGeminiCascade(
    apiKey,
    {
      contents: [
        {
          parts: [
            { text: prompt },
            { inlineData: { mimeType, data: imageBase64 } },
          ],
        },
      ],
    },
    true,
    16000
  );

  if (!out.ok) {
    return res.status(out.status || 502).json({
      ok: false,
      code: out.code || 'UPSTREAM_ERROR',
      error: out.error || 'تعذّرت قراءة الغلاف بالذكاء حالياً.',
    });
  }

  try {
    const textPart = extractTextFromGeminiPayload(out.payload);
    const parsed = parseJsonFromGeminiText(textPart);

    const clampConfidence = (v) =>
      Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
    const rawFieldConf =
      parsed.fieldConfidence && typeof parsed.fieldConfidence === 'object'
        ? parsed.fieldConfidence
        : {};
    const fieldConfidence = {
      title: clampConfidence(rawFieldConf.title),
      author: clampConfidence(rawFieldConf.author),
      editor: clampConfidence(rawFieldConf.editor),
      publisher: clampConfidence(rawFieldConf.publisher),
      edition: clampConfidence(rawFieldConf.edition),
      isbn: clampConfidence(rawFieldConf.isbn),
    };
    const rawVol = Number(parsed.volumeCount);
    const volumeCount =
      Number.isFinite(rawVol) && rawVol >= 1 ? Math.min(500, Math.round(rawVol)) : 1;

    const extracted = {
      title: String(parsed.title || '').trim().slice(0, 250),
      author: String(parsed.author || '').trim().slice(0, 200),
      editor: String(parsed.editor || '').trim().slice(0, 200),
      publisher: String(parsed.publisher || '').trim().slice(0, 160),
      edition: String(parsed.edition || '').trim().slice(0, 80),
      volumeCount,
      publishedYear:
        Number(parsed.publishedYear) >= 500 && Number(parsed.publishedYear) <= 2100
          ? Math.round(Number(parsed.publishedYear))
          : 0,
      isbn: String(parsed.isbn || '').replace(/[^0-9Xx]/g, '').slice(0, 17),
      language: String(parsed.language || 'ar').trim().slice(0, 16),
      categoryKey: VALID_CATEGORIES.has(String(parsed.categoryKey || ''))
        ? String(parsed.categoryKey)
        : 'general',
      deweyCode: String(parsed.deweyCode || '').trim().slice(0, 12),
      description: String(parsed.description || '').trim().slice(0, 1200),
      tags: Array.isArray(parsed.tags)
        ? parsed.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 6)
        : [],
      confidence: clampConfidence(parsed.confidence || 0),
      fieldConfidence,
      reason: String(parsed.reason || 'تحليل ذكي لغلاف الكتاب').trim().slice(0, 260),
    };

    const searchQuery = [extracted.title, extracted.author].filter(Boolean).join(' ').trim();
    const [isbnMatch, searchMatches] = await Promise.all([
      extracted.isbn.length >= 10
        ? lookupExternalByIsbn(extracted.isbn).catch(() => null)
        : Promise.resolve(null),
      searchQuery.length >= 2
        ? searchExternalCatalog(searchQuery).catch(() => [])
        : Promise.resolve([]),
    ]);

    const catalogMatches = dedupeResults([
      ...(isbnMatch ? [isbnMatch] : []),
      ...searchMatches,
    ]).slice(0, 6);

    const bestCatalog = catalogMatches[0] || null;
    const merged = {
      title: extracted.title || bestCatalog?.title || '',
      author: extracted.author || bestCatalog?.author || '',
      editor: extracted.editor,
      publisher: extracted.publisher || bestCatalog?.publisher || '',
      edition: extracted.edition,
      volumeCount: extracted.volumeCount,
      publishedYear: extracted.publishedYear || bestCatalog?.publishedYear || 0,
      pageCount: bestCatalog?.pageCount || 0,
      isbn: extracted.isbn || bestCatalog?.isbn || '',
      description: extracted.description || bestCatalog?.description || '',
      categories: bestCatalog?.categories || [],
      coverUrl: bestCatalog?.coverUrl || '',
      language: extracted.language || bestCatalog?.language || 'ar',
      tags: extracted.tags,
      categoryKey: extracted.categoryKey,
      deweyCode: extracted.deweyCode,
      confidence: extracted.confidence,
      fieldConfidence,
      reason: extracted.reason,
    };

    return res.json({
      ok: true,
      engine: 'gemini',
      modelUsed: out.model,
      extracted,
      merged,
      fieldConfidence,
      catalogMatches,
    });
  } catch {
    return res.status(502).json({
      ok: false,
      code: 'UPSTREAM_ERROR',
      error: 'تعذّر تنسيق نتيجة الذكاء الاصطناعي — حاول مرة أخرى.',
    });
  }
});

function isPrivateOrReservedIpv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  return false;
}

function expandIpv6Hextets(rawIp) {
  const cleaned = rawIp.split('%')[0].toLowerCase();
  const doubleColonParts = cleaned.split('::');
  if (doubleColonParts.length > 2) return null;

  const parseSide = (side) => {
    if (!side) return [];
    const tokens = side.split(':');
    const out = [];
    for (const token of tokens) {
      if (token.includes('.')) {
        const ipv4 = token.split('.').map(Number);
        if (ipv4.length !== 4 || ipv4.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
          return null;
        }
        out.push((ipv4[0] << 8) | ipv4[1], (ipv4[2] << 8) | ipv4[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
        out.push(parseInt(token, 16));
      }
    }
    return out;
  };

  const left = parseSide(doubleColonParts[0]);
  if (!left) return null;

  if (doubleColonParts.length === 1) {
    return left.length === 8 ? left : null;
  }

  const right = parseSide(doubleColonParts[1]);
  if (!right) return null;
  const missing = 8 - left.length - right.length;
  if (missing < 0) return null;
  return [...left, ...new Array(missing).fill(0), ...right];
}

function isPrivateOrReservedIp(rawIp) {
  const ip = String(rawIp || '').trim().replace(/^\[|\]$/g, '');
  const version = net.isIP(ip);
  if (version === 4) {
    return isPrivateOrReservedIpv4(ip);
  }
  if (version === 6) {
    const hextets = expandIpv6Hextets(ip);
    if (!hextets) return true;
    const isAllZeroPrefix = hextets.slice(0, 7).every((h) => h === 0);
    if (isAllZeroPrefix && (hextets[7] === 0 || hextets[7] === 1)) return true;

    const isV4Mapped =
      hextets.slice(0, 5).every((h) => h === 0) && hextets[5] === 0xffff;
    if (isV4Mapped) {
      const a = (hextets[6] >> 8) & 0xff;
      const b = hextets[6] & 0xff;
      const c = (hextets[7] >> 8) & 0xff;
      const d = hextets[7] & 0xff;
      return isPrivateOrReservedIpv4(`${a}.${b}.${c}.${d}`);
    }

    const first = hextets[0];
    if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7
    if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10
    if ((first & 0xff00) === 0xff00) return true; // ff00::/8
    return false;
  }
  return true;
}

async function assertSafePublicHttpsUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('رابط WebDAV غير صالح.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('يجب أن يبدأ رابط WebDAV بـ https:// لحماية بياناتك.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('يرجى عدم وضع اسم المستخدم أو كلمة المرور داخل الرابط.');
  }

  const cleanHost = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !cleanHost ||
    cleanHost === 'localhost' ||
    cleanHost.endsWith('.localhost') ||
    cleanHost.endsWith('.local') ||
    cleanHost.endsWith('.internal') ||
    cleanHost === 'metadata.google.internal'
  ) {
    throw new Error('النطاق المحلي أو الداخلي غير مسموح به لأسباب أمنية.');
  }

  if (net.isIP(cleanHost) !== 0) {
    if (isPrivateOrReservedIp(cleanHost)) {
      throw new Error('عنوان IP الخاص أو الداخلي غير مسموح به.');
    }
    return parsed;
  }

  let resolved;
  try {
    resolved = await dns.lookup(cleanHost, { all: true, verbatim: true });
  } catch {
    throw new Error('تعذّر الوصول إلى نطاق خادم WebDAV المحدّد.');
  }

  if (!Array.isArray(resolved) || resolved.length === 0) {
    throw new Error('لم يُعثر على عنوان صالح لنطاق خادم WebDAV.');
  }

  for (const addr of resolved) {
    if (isPrivateOrReservedIp(addr.address)) {
      throw new Error('خادم WebDAV يشير إلى عنوان داخلي غير مسموح به.');
    }
  }

  return parsed;
}

app.post('/api/personal-cloud/webdav', async (req, res) => {
  const action = String(req.body?.action || '').trim();
  const rawUrl = String(req.body?.url || '').trim();
  const username = String(req.body?.username ?? '').slice(0, 256);
  const password = String(req.body?.password ?? '').slice(0, 512);
  const payload = req.body?.payload;

  if (action !== 'test' && action !== 'pull' && action !== 'push') {
    return res.status(400).json({ ok: false, error: 'عملية WebDAV غير صالحة.' });
  }

  let targetUrl;
  try {
    targetUrl = await assertSafePublicHttpsUrl(rawUrl);
  } catch (err) {
    return res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : 'رابط WebDAV غير صالح.',
    });
  }

  const baseHeaders = {
    'User-Agent': 'KhizanahSmartLibrary/2.2',
  };
  if (username || password) {
    baseHeaders.Authorization = `Basic ${Buffer.from(`${username}:${password}`, 'utf8').toString('base64')}`;
  }

  const redirectMsg = 'يرجى إدخال الرابط المباشر النهائي لملف WebDAV بدون إعادة توجيه.';

  try {
    if (action === 'test') {
      const headRes = await fetch(targetUrl.toString(), {
        method: 'HEAD',
        headers: baseHeaders,
        redirect: 'manual',
        signal: AbortSignal.timeout(12000),
      });

      if (headRes.status >= 300 && headRes.status < 400) {
        return res.status(400).json({ ok: false, error: redirectMsg });
      }
      if (headRes.status === 401 || headRes.status === 403) {
        return res.status(401).json({ ok: false, error: 'بيانات الدخول إلى WebDAV غير صحيحة.' });
      }
      if (headRes.status === 200 || headRes.status === 204) {
        return res.json({
          ok: true,
          exists: true,
          message: 'تم الاتصال بنجاح وتم العثور على ملف المكتبة.',
        });
      }
      if (headRes.status === 404) {
        let parentUrl;
        try {
          parentUrl = await assertSafePublicHttpsUrl(new URL('.', targetUrl).toString());
        } catch (err) {
          return res.status(400).json({
            ok: false,
            error: err instanceof Error ? err.message : 'المجلد الهدف غير صالح.',
          });
        }
        const propRes = await fetch(parentUrl.toString(), {
          method: 'PROPFIND',
          headers: { ...baseHeaders, Depth: '0' },
          redirect: 'manual',
          signal: AbortSignal.timeout(12000),
        });
        if (propRes.status >= 300 && propRes.status < 400) {
          return res.status(400).json({ ok: false, error: redirectMsg });
        }
        if (propRes.status === 401 || propRes.status === 403) {
          return res.status(401).json({ ok: false, error: 'بيانات الدخول إلى WebDAV غير صحيحة.' });
        }
        if ([200, 204, 207, 405].includes(propRes.status)) {
          return res.json({
            ok: true,
            exists: false,
            message: 'تم الاتصال بخادم WebDAV بنجاح — سيُنشأ الملف عند أول رفع.',
          });
        }
        return res.status(502).json({
          ok: false,
          error: `تعذّر التحقق من مجلد WebDAV (رمز ${propRes.status}).`,
        });
      }
      return res.status(502).json({
        ok: false,
        error: `تعذّر الاتصال بخادم WebDAV (رمز ${headRes.status}).`,
      });
    }

    if (action === 'pull') {
      const getRes = await fetch(targetUrl.toString(), {
        method: 'GET',
        headers: { ...baseHeaders, Accept: 'application/json' },
        redirect: 'manual',
        signal: AbortSignal.timeout(12000),
      });

      if (getRes.status >= 300 && getRes.status < 400) {
        return res.status(400).json({ ok: false, error: redirectMsg });
      }
      if (getRes.status === 401 || getRes.status === 403) {
        return res.status(401).json({ ok: false, error: 'بيانات الدخول إلى WebDAV غير صحيحة.' });
      }
      if (getRes.status === 404) {
        return res.status(404).json({ ok: false, error: 'لم يُعثر على ملف نسخة في هذا المسار بعد.' });
      }
      if (!getRes.ok) {
        return res.status(502).json({
          ok: false,
          error: `تعذّر جلب الملف من WebDAV (رمز ${getRes.status}).`,
        });
      }

      let parsedPayload;
      try {
        parsedPayload = await getRes.json();
      } catch {
        return res.status(400).json({ ok: false, error: 'محتوى ملف WebDAV ليس JSON صالحاً.' });
      }
      if (!parsedPayload || typeof parsedPayload !== 'object' || !Array.isArray(parsedPayload.books)) {
        return res.status(400).json({ ok: false, error: 'ملف WebDAV لا يحتوي على بنية مكتبة صالحة.' });
      }
      return res.json({ ok: true, payload: parsedPayload });
    }

    // push
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return res.status(400).json({ ok: false, error: 'بيانات المكتبة المرسلة غير صالحة.' });
    }
    const serialized = JSON.stringify(payload, null, 2);
    if (Buffer.byteLength(serialized, 'utf8') > 3_800_000) {
      return res.status(413).json({ ok: false, error: 'حجم نسخة المكتبة يتجاوز الحد المسموح للرفع (3.8MB).' });
    }

    const putRes = await fetch(targetUrl.toString(), {
      method: 'PUT',
      headers: {
        ...baseHeaders,
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: serialized,
      redirect: 'manual',
      signal: AbortSignal.timeout(12000),
    });

    if (putRes.status >= 300 && putRes.status < 400) {
      return res.status(400).json({ ok: false, error: redirectMsg });
    }
    if (putRes.status === 401 || putRes.status === 403) {
      return res.status(401).json({ ok: false, error: 'بيانات الدخول إلى WebDAV غير صحيحة.' });
    }
    if (putRes.status === 409) {
      return res.status(409).json({ ok: false, error: 'المجلد الهدف غير موجود على خادم WebDAV.' });
    }
    if ([200, 201, 204].includes(putRes.status)) {
      return res.json({ ok: true, syncedAt: Date.now() });
    }
    return res.status(502).json({
      ok: false,
      error: `تعذّر حفظ الملف على خادم WebDAV (رمز ${putRes.status}).`,
    });
  } catch {
    return res.status(502).json({
      ok: false,
      error: 'تعذّر الاتصال بخادم WebDAV أو انتهت مهلة الطلب.',
    });
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use(
  '/ocr/worker',
  express.static(path.join(__dirname, 'node_modules/tesseract.js/dist'), {
    maxAge: '30d',
  })
);
app.use(
  '/ocr/core',
  express.static(path.join(__dirname, 'node_modules/tesseract.js-core'), {
    maxAge: '30d',
  })
);

app.use(
  express.static(distDir, {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.webmanifest')) {
        res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      }
      if (filePath.endsWith('sw.js') || filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    },
  })
);

app.use((_req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.sendFile(path.join(distDir, 'index.html'));
});

const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(port, host, () => {
  console.log(`Khizanah Smart Library listening on http://localhost:${port}`);
});
