import {
  CATEGORY_CATALOG,
  DEWEY_TABLE,
  getCategoryMeta,
  getDeweyLabel,
} from '../data/deweyCatalog.js';
import type {
  Book,
  ClassificationMode,
  ClassificationSuggestion,
  PlacementRule,
  ReorgMove,
  Shelf,
} from '../types';

export function normalizeArabic(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // remove tashkeel
    .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627') // أ إ آ ٱ -> ا
    .replace(/\u0649/g, '\u064A') // ى -> ي
    .replace(/\u0629/g, '\u0647') // ة -> ه
    .replace(/\u0640/g, '') // tatweel
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface AuthorEntry {
  match: string;
  categoryKey: string;
  deweyCode: string;
  label: string;
}

const KNOWN_AUTHORS: AuthorEntry[] = [
  // العلوم الشرعية
  { match: 'ابن تيميه', categoryKey: 'islamic', deweyCode: '214', label: 'العقيدة والفقه' },
  { match: 'ابن القيم', categoryKey: 'islamic', deweyCode: '217', label: 'التزكية والرقائق والفقه' },
  { match: 'ابن كثير', categoryKey: 'islamic', deweyCode: '212', label: 'التفسير والتاريخ' },
  { match: 'الطبري', categoryKey: 'islamic', deweyCode: '212', label: 'التفسير والتاريخ' },
  { match: 'القرطبي', categoryKey: 'islamic', deweyCode: '212', label: 'التفسير' },
  { match: 'السعدي', categoryKey: 'islamic', deweyCode: '212', label: 'التفسير' },
  { match: 'البخاري', categoryKey: 'islamic', deweyCode: '213', label: 'الحديث الشريف' },
  { match: 'مسلم', categoryKey: 'islamic', deweyCode: '213', label: 'الحديث الشريف' },
  { match: 'النووي', categoryKey: 'islamic', deweyCode: '213', label: 'الحديث والفقه' },
  { match: 'الالباني', categoryKey: 'islamic', deweyCode: '213', label: 'الحديث الشريف' },
  { match: 'ابن حجر', categoryKey: 'islamic', deweyCode: '213', label: 'الحديث الشريف' },
  { match: 'ابن عثيمين', categoryKey: 'islamic', deweyCode: '215', label: 'الفقه والعقيدة' },
  { match: 'ابن باز', categoryKey: 'islamic', deweyCode: '219', label: 'الفتاوى والعقيدة' },
  { match: 'الغزالي', categoryKey: 'islamic', deweyCode: '217', label: 'التزكية والفكر' },
  { match: 'الشاطبي', categoryKey: 'islamic', deweyCode: '216', label: 'أصول الفقه' },
  { match: 'الشافعي', categoryKey: 'islamic', deweyCode: '215', label: 'الفقه والأصول' },
  { match: 'ابن قدامه', categoryKey: 'islamic', deweyCode: '215', label: 'الفقه الإسلامي' },
  { match: 'المباركفوري', categoryKey: 'islamic', deweyCode: '218', label: 'السيرة النبوية' },
  { match: 'ابن هشام', categoryKey: 'islamic', deweyCode: '218', label: 'السيرة النبوية' },
  { match: 'السكران', categoryKey: 'islamic', deweyCode: '217', label: 'التزكية والفكر' },
  { match: 'الطريفي', categoryKey: 'islamic', deweyCode: '213', label: 'الحديث والفقه' },
  { match: 'الحويني', categoryKey: 'islamic', deweyCode: '213', label: 'الحديث' },
  { match: 'مالك بن نبي', categoryKey: 'philosophy', deweyCode: '189', label: 'الفكر والحضارة' },
  { match: 'محمد الغزالي', categoryKey: 'islamic', deweyCode: '217', label: 'الدعوة والفكر الإسلامي' },
  { match: 'المسيري', categoryKey: 'philosophy', deweyCode: '100', label: 'الفكر والفلسفة' },
  { match: 'الشعراوي', categoryKey: 'islamic', deweyCode: '212', label: 'التفسير' },
  // التاريخ والسير
  { match: 'ابن خلدون', categoryKey: 'history', deweyCode: '900', label: 'التاريخ والعمران' },
  { match: 'الذهبي', categoryKey: 'history', deweyCode: '920', label: 'التراجم والتاريخ' },
  { match: 'ابن بطوطه', categoryKey: 'history', deweyCode: '910', label: 'أدب الرحلات' },
  { match: 'ابن جبير', categoryKey: 'history', deweyCode: '910', label: 'الرحلات' },
  { match: 'الصلابي', categoryKey: 'history', deweyCode: '956', label: 'التاريخ الإسلامي' },
  { match: 'راغب السرجاني', categoryKey: 'history', deweyCode: '956', label: 'التاريخ الإسلامي' },
  { match: 'شاكر', categoryKey: 'history', deweyCode: '956', label: 'التاريخ الإسلامي' },
  { match: 'علي الطنطاوي', categoryKey: 'history', deweyCode: '920', label: 'الأدب والذكريات' },
  { match: 'طنطاوي', categoryKey: 'history', deweyCode: '920', label: 'الأدب والذكريات' },
  { match: 'يوفال نوح هراري', categoryKey: 'history', deweyCode: '900', label: 'التاريخ العام' },
  { match: 'harari', categoryKey: 'history', deweyCode: '900', label: 'التاريخ العام' },
  { match: 'دورانت', categoryKey: 'history', deweyCode: '900', label: 'قصة الحضارة' },
  { match: 'عبدالله العروي', categoryKey: 'history', deweyCode: '956', label: 'التاريخ والفكر' },
  // الأدب والشعر والرواية
  { match: 'الجاحظ', categoryKey: 'literature', deweyCode: '810', label: 'الأدب العربي الكلاسيكي' },
  { match: 'المتنبي', categoryKey: 'literature', deweyCode: '811', label: 'الشعر العربي' },
  { match: 'ابو العلاء', categoryKey: 'literature', deweyCode: '811', label: 'الشعر والأدب' },
  { match: 'شوقي', categoryKey: 'literature', deweyCode: '811', label: 'الشعر العربي' },
  { match: 'الرافعي', categoryKey: 'literature', deweyCode: '814', label: 'الأدب والمقالات' },
  { match: 'المنفلوطي', categoryKey: 'literature', deweyCode: '813', label: 'الأدب العربي' },
  { match: 'العقاد', categoryKey: 'literature', deweyCode: '814', label: 'الأدب والتراجم' },
  { match: 'طه حسين', categoryKey: 'literature', deweyCode: '810', label: 'الأدب العربي' },
  { match: 'نجيب محفوظ', categoryKey: 'literature', deweyCode: '813', label: 'الرواية العربية' },
  { match: 'رضوي عاشور', categoryKey: 'literature', deweyCode: '813', label: 'الرواية العربية' },
  { match: 'غسان كنفاني', categoryKey: 'literature', deweyCode: '813', label: 'الرواية العربية' },
  { match: 'غازي القصيبي', categoryKey: 'literature', deweyCode: '813', label: 'الأدب والإدارة' },
  { match: 'احمد خالد توفيق', categoryKey: 'literature', deweyCode: '813', label: 'الرواية العربية' },
  { match: 'خالد حسيني', categoryKey: 'literature', deweyCode: '823', label: 'الرواية العالمية' },
  { match: 'hosseini', categoryKey: 'literature', deweyCode: '823', label: 'الرواية العالمية' },
  { match: 'دوستويفسكي', categoryKey: 'literature', deweyCode: '823', label: 'الرواية العالمية' },
  { match: 'dostoevsky', categoryKey: 'literature', deweyCode: '823', label: 'الرواية العالمية' },
  { match: 'تولستوي', categoryKey: 'literature', deweyCode: '823', label: 'الرواية العالمية' },
  { match: 'tolstoy', categoryKey: 'literature', deweyCode: '823', label: 'الرواية العالمية' },
  { match: 'اورويل', categoryKey: 'literature', deweyCode: '823', label: 'الرواية العالمية' },
  { match: 'orwell', categoryKey: 'literature', deweyCode: '823', label: 'الرواية العالمية' },
  { match: 'باولو كويلو', categoryKey: 'literature', deweyCode: '823', label: 'الرواية العالمية' },
  { match: 'coelho', categoryKey: 'literature', deweyCode: '823', label: 'الرواية العالمية' },
  { match: 'ايمن العتوم', categoryKey: 'literature', deweyCode: '813', label: 'الرواية العربية' },
  { match: 'احمد خيري العمري', categoryKey: 'islamic', deweyCode: '217', label: 'الفكر الإسلامي' },
  { match: 'بكر ابو زيد', categoryKey: 'language', deweyCode: '410', label: 'اللغة والأدب والطلب' },
  { match: 'عبدالله الغذامي', categoryKey: 'literature', deweyCode: '810', label: 'النقد الأدبي' },
  { match: 'محمود شاكر', categoryKey: 'literature', deweyCode: '810', label: 'الأدب واللغة' },
  { match: 'سعود السنعوسي', categoryKey: 'literature', deweyCode: '813', label: 'الرواية العربية' },
  // اللغة
  { match: 'ابن منظور', categoryKey: 'language', deweyCode: '413', label: 'المعاجم العربية' },
  { match: 'ابن مالك', categoryKey: 'language', deweyCode: '415', label: 'النحو والصرف' },
  { match: 'سيبويه', categoryKey: 'language', deweyCode: '415', label: 'النحو العربي' },
  { match: 'الجرجاني', categoryKey: 'language', deweyCode: '414', label: 'البلاغة العربية' },
  { match: 'السكاكي', categoryKey: 'language', deweyCode: '414', label: 'البلاغة العربية' },
  { match: 'ابن جني', categoryKey: 'language', deweyCode: '410', label: 'فقه اللغة' },
  { match: 'الزجاج', categoryKey: 'language', deweyCode: '415', label: 'النحو واللغة' },
  // تطوير الذات وعلم النفس
  { match: 'جيمس كلير', categoryKey: 'self_dev', deweyCode: '158', label: 'العادات وتطوير الذات' },
  { match: 'james clear', categoryKey: 'self_dev', deweyCode: '158', label: 'العادات وتطوير الذات' },
  { match: 'كال نيوبورت', categoryKey: 'self_dev', deweyCode: '158', label: 'التركيز والإنتاجية' },
  { match: 'cal newport', categoryKey: 'self_dev', deweyCode: '158', label: 'التركيز والإنتاجية' },
  { match: 'ستيفن كوفي', categoryKey: 'self_dev', deweyCode: '158', label: 'الفعالية والقيادة' },
  { match: 'stephen covey', categoryKey: 'self_dev', deweyCode: '158', label: 'الفعالية والقيادة' },
  { match: 'ديل كارنيجي', categoryKey: 'self_dev', deweyCode: '158', label: 'العلاقات والتواصل' },
  { match: 'dale carnegie', categoryKey: 'self_dev', deweyCode: '158', label: 'العلاقات والتواصل' },
  { match: 'دانيال كانمان', categoryKey: 'self_dev', deweyCode: '150', label: 'علم النفس المعرفي' },
  { match: 'kahneman', categoryKey: 'self_dev', deweyCode: '150', label: 'علم النفس المعرفي' },
  { match: 'مالكولم جلادويل', categoryKey: 'self_dev', deweyCode: '150', label: 'علم النفس والاجتماع' },
  { match: 'gladwell', categoryKey: 'self_dev', deweyCode: '150', label: 'علم النفس والاجتماع' },
  { match: 'مارك مانسون', categoryKey: 'self_dev', deweyCode: '158', label: 'تطوير الذات' },
  { match: 'روبرت غرين', categoryKey: 'self_dev', deweyCode: '158', label: 'الاستراتيجية والسلوك' },
  { match: 'robert greene', categoryKey: 'self_dev', deweyCode: '158', label: 'الاستراتيجية والسلوك' },
  { match: 'ديفيد الين', categoryKey: 'self_dev', deweyCode: '158', label: 'إدارة المهام والوقت' },
  { match: 'جاسر العودة', categoryKey: 'islamic', deweyCode: '216', label: 'مقاصد الشريعة' },
  // الاقتصاد والإدارة
  { match: 'مورجان هاوسل', categoryKey: 'social', deweyCode: '330', label: 'المال والاستثمار' },
  { match: 'morgan housel', categoryKey: 'social', deweyCode: '330', label: 'المال والاستثمار' },
  { match: 'روبرت كيوساكي', categoryKey: 'social', deweyCode: '330', label: 'الثقافة المالية' },
  { match: 'kiyosaki', categoryKey: 'social', deweyCode: '330', label: 'الثقافة المالية' },
  { match: 'بيتر ثيل', categoryKey: 'social', deweyCode: '650', label: 'ريادة الأعمال' },
  { match: 'peter thiel', categoryKey: 'social', deweyCode: '650', label: 'ريادة الأعمال' },
  { match: 'بيتر دراكر', categoryKey: 'social', deweyCode: '658', label: 'الإدارة' },
  { match: 'drucker', categoryKey: 'social', deweyCode: '658', label: 'الإدارة' },
  { match: 'بنجامين جراهام', categoryKey: 'social', deweyCode: '330', label: 'الاستثمار' },
  { match: 'نسيم طالب', categoryKey: 'social', deweyCode: '330', label: 'الاقتصاد والاحتمالات' },
  { match: 'taleb', categoryKey: 'social', deweyCode: '330', label: 'الاقتصاد والاحتمالات' },
  // العلوم والتقنية
  { match: 'ستيفن هوكينج', categoryKey: 'science', deweyCode: '520', label: 'الفيزياء والفلك' },
  { match: 'hawking', categoryKey: 'science', deweyCode: '520', label: 'الفيزياء والفلك' },
  { match: 'كارل ساغان', categoryKey: 'science', deweyCode: '520', label: 'الفلك والعلوم' },
  { match: 'sagan', categoryKey: 'science', deweyCode: '520', label: 'الفلك والعلوم' },
  { match: 'روبرت مارتن', categoryKey: 'technology', deweyCode: '004', label: 'هندسة البرمجيات' },
  { match: 'robert martin', categoryKey: 'technology', deweyCode: '004', label: 'هندسة البرمجيات' },
  { match: 'مارتن فاولر', categoryKey: 'technology', deweyCode: '004', label: 'البرمجة وتصميم النظم' },
  { match: 'مصطفي محمود', categoryKey: 'philosophy', deweyCode: '100', label: 'الفكر والعلم والإيمان' },
];

function hasWholeTerm(normalizedText: string, term: string): boolean {
  const t = normalizeArabic(term);
  if (!t) return false;
  return ` ${normalizedText} `.includes(` ${t} `);
}

function inferDeweySubcode(normalizedAll: string, categoryKey: string): string {
  const deweyRules: Array<{ categoryKey: string; code: string; terms: string[] }> = [
    { categoryKey: 'islamic', code: '212', terms: ['تفسير', 'التفسير', 'معاني القران', 'تدبر'] },
    { categoryKey: 'islamic', code: '213', terms: ['حديث', 'الحديث', 'صحيح', 'سنن', 'رياض الصالحين', 'الاربعين', 'الاربعون', 'مسند'] },
    { categoryKey: 'islamic', code: '214', terms: ['عقيده', 'توحيد', 'ايمان', 'الاسماء الحسني', 'واسطيه', 'طحاويه'] },
    { categoryKey: 'islamic', code: '215', terms: ['فقه', 'الاحكام', 'المغني', 'المجموع', 'طهاره', 'صلاه', 'زكاه', 'صيام', 'بيوع'] },
    { categoryKey: 'islamic', code: '216', terms: ['اصول الفقه', 'مقاصد الشريعه', 'قواعد فقهيه'] },
    { categoryKey: 'islamic', code: '217', terms: ['تزكيه', 'رقائق', 'الداء والدواء', 'مدارج', 'القلوب', 'الاذكار', 'دعاء', 'احياء علوم'] },
    { categoryKey: 'islamic', code: '218', terms: ['سيره', 'الرحيق المختوم', 'نبويه', 'غزوات', 'شمائل'] },
    { categoryKey: 'islamic', code: '219', terms: ['فتاوي', 'مجموع الفتاوي'] },
    { categoryKey: 'language', code: '413', terms: ['معجم', 'قاموس', 'لسان العرب'] },
    { categoryKey: 'language', code: '414', terms: ['بلاغه', 'اعجاز', 'بيان'] },
    { categoryKey: 'language', code: '415', terms: ['نحو', 'صرف', 'اجروميه', 'الفيه', 'اعراب'] },
    { categoryKey: 'literature', code: '811', terms: ['ديوان', 'شعر', 'قصيده', 'شعراء', 'معلقات'] },
    { categoryKey: 'literature', code: '813', terms: ['روايه', 'قصه', 'قصص', 'novel', 'fiction'] },
    { categoryKey: 'literature', code: '814', terms: ['مقالات', 'خواطر', 'وحي القلم'] },
    { categoryKey: 'history', code: '910', terms: ['رحله', 'رحلات', 'جغرافيا', 'اطلس'] },
    { categoryKey: 'history', code: '920', terms: ['تراجم', 'اعلام', 'سير اعلام', 'مذكرات', 'ذكريات'] },
    { categoryKey: 'history', code: '953', terms: ['السعوديه', 'الجزيره العربيه', 'نجد', 'الحجاز', 'الرياض'] },
    { categoryKey: 'history', code: '956', terms: ['الاندلس', 'بغداد', 'دمشق', 'القدس', 'مصر', 'العثماني', 'العباسي'] },
    { categoryKey: 'self_dev', code: '158', terms: ['عادات', 'انتاجيه', 'تركيز', 'تطوير الذات', 'habits', 'productivity', 'atomic'] },
    { categoryKey: 'social', code: '330', terms: ['اقتصاد', 'استثمار', 'مال', 'اسهم', 'ثروه', 'money', 'finance', 'investing'] },
    { categoryKey: 'social', code: '658', terms: ['اداره', 'قياده', 'مشاريع', 'تسويق', 'business', 'management'] },
    { categoryKey: 'technology', code: '004', terms: ['برمجه', 'حاسب', 'خوارزميات', 'coding', 'programming', 'software', 'python'] },
    { categoryKey: 'technology', code: '006', terms: ['ذكاء اصطناعي', 'تعلم الاله', 'بيانات', 'ai', 'machine learning'] },
    { categoryKey: 'technology', code: '610', terms: ['طب', 'صحه', 'تغذيه', 'علاج', 'medicine', 'health'] },
    { categoryKey: 'science', code: '520', terms: ['فلك', 'كون', 'فضاء', 'نجوم', 'astronomy', 'cosmos'] },
    { categoryKey: 'science', code: '530', terms: ['فيزياء', 'نسبية', 'كم', 'physics'] },
    { categoryKey: 'arts', code: '745', terms: ['خط عربي', 'زخرفه', 'calligraphy'] },
  ];

  for (const rule of deweyRules) {
    if (rule.categoryKey !== categoryKey) continue;
    if (rule.terms.some((t) => hasWholeTerm(normalizedAll, t))) {
      return rule.code;
    }
  }
  return getCategoryMeta(categoryKey).defaultDewey;
}

function parseDeweyNumber(code: string): number {
  const m = String(code || '').match(/\d{1,3}/);
  if (!m) return 0;
  return Math.max(0, Math.min(999, Number(m[0])));
}

function chooseShelfForClassification(
  categoryKey: string,
  deweyCode: string,
  normalizedAll: string,
  shelves: Shelf[],
  books: Book[],
  mode: ClassificationMode,
  matchedRule: PlacementRule | null,
  excludeBookId?: string
): {
  shelf: Shelf | null;
  alternative: Shelf | null;
  isFull: boolean;
  positionInShelf: number;
  reasonSuffix: string;
} {
  if (shelves.length === 0) {
    return {
      shelf: null,
      alternative: null,
      isFull: false,
      positionInShelf: 1,
      reasonSuffix: 'لا توجد رفوف مهيّأة بعد',
    };
  }

  const countByShelf = new Map<string, number>();
  for (const b of books) {
    if (b.readingStatus === 'wishlist') continue;
    if (excludeBookId && b.id === excludeBookId) continue;
    if (!b.shelfId) continue;
    countByShelf.set(b.shelfId, (countByShelf.get(b.shelfId) || 0) + 1);
  }

  let primaryShelf: Shelf | null = null;
  let reasonSuffix = '';

  if (matchedRule) {
    const ruleShelf = shelves.find((s) => s.id === matchedRule.targetShelfId);
    if (ruleShelf) {
      primaryShelf = ruleShelf;
      reasonSuffix = `قاعدتك المخصّصة: "${matchedRule.matchValue}"`;
    }
  }

  const deweyNum = parseDeweyNumber(deweyCode);

  if (!primaryShelf) {
    const scored = shelves.map((shelf) => {
      let score = 0;
      const shelfKeywords = (shelf.keywords || []).map(normalizeArabic).filter(Boolean);

      // Dewey range match
      const inRange = deweyNum >= shelf.deweyStart && deweyNum <= shelf.deweyEnd;
      if (inRange) {
        score += mode === 'dewey' ? 50 : 28;
        // Favor narrower Dewey ranges (more specific shelves)
        const span = Math.max(1, shelf.deweyEnd - shelf.deweyStart);
        score += Math.max(0, Math.round(20 - span / 50));
      }

      // Category key match
      if (shelf.categoryKey === categoryKey) {
        score += mode === 'dewey' ? 22 : 42;
      }

      // Shelf name & keyword overlap
      const shelfNameNorm = normalizeArabic(shelf.name);
      for (const kw of shelfKeywords) {
        if (kw.length >= 2 && normalizedAll.includes(kw)) {
          score += 18;
        }
      }
      const nameWords = shelfNameNorm.split(' ').filter((w) => w.length >= 3);
      for (const word of nameWords) {
        if (word !== 'رف' && normalizedAll.includes(word)) {
          score += 6;
        }
      }

      // Prefer physical shelves slightly over virtual "current reading" shelf when tied
      if (shelf.shelfType === 'physical') {
        score += 3;
      }

      return { shelf, score };
    });

    scored.sort((a, b) => b.score - a.score || a.shelf.sortOrder - b.shelf.sortOrder);
    primaryShelf = scored[0].shelf;
  }

  const currentCount = countByShelf.get(primaryShelf.id) || 0;
  const isFull = currentCount >= Math.max(1, primaryShelf.capacity);

  let alternative: Shelf | null = null;
  if (isFull) {
    alternative =
      shelves.find(
        (s) =>
          s.id !== primaryShelf!.id &&
          (s.categoryKey === categoryKey ||
            (deweyNum >= s.deweyStart && deweyNum <= s.deweyEnd)) &&
          (countByShelf.get(s.id) || 0) < s.capacity
      ) ||
      shelves.find(
        (s) =>
          s.id !== primaryShelf!.id &&
          (countByShelf.get(s.id) || 0) < s.capacity
      ) ||
      null;
  }

  return {
    shelf: primaryShelf,
    alternative,
    isFull,
    positionInShelf: currentCount + 1,
    reasonSuffix,
  };
}

export function classifyBook(input: {
  title: string;
  author: string;
  description?: string;
  categories?: string[];
  tags?: string[];
  deweyOverride?: string;
  aiHint?: {
    categoryKey?: string;
    deweyCode?: string;
    confidence?: number;
    reason?: string;
  };
  mode: ClassificationMode;
  shelves: Shelf[];
  books: Book[];
  rules: PlacementRule[];
  excludeBookId?: string;
}): ClassificationSuggestion {
  const titleNorm = normalizeArabic(input.title);
  const authorNorm = normalizeArabic(input.author);
  const descNorm = normalizeArabic(input.description || '');
  const catsNorm = normalizeArabic((input.categories || []).join(' '));
  const tagsNorm = normalizeArabic((input.tags || []).join(' '));
  const allNorm = `${titleNorm} ${authorNorm} ${catsNorm} ${tagsNorm} ${descNorm}`.trim();

  // 1. Check user-defined placement rules first (highest priority)
  let matchedRule: PlacementRule | null = null;
  for (const rule of input.rules) {
    const valNorm = normalizeArabic(rule.matchValue);
    if (!valNorm) continue;
    if (rule.matchType === 'author' && authorNorm && authorNorm.includes(valNorm)) {
      matchedRule = rule;
      break;
    }
    if (rule.matchType === 'keyword' && allNorm.includes(valNorm)) {
      matchedRule = rule;
      break;
    }
    if (
      rule.matchType === 'dewey_prefix' &&
      input.deweyOverride &&
      input.deweyOverride.startsWith(rule.matchValue.trim())
    ) {
      matchedRule = rule;
      break;
    }
  }

  // 2. Check known author directory
  let categoryKey = 'general';
  let deweyCode = '000';
  let confidence = 45;
  let baseReason = 'تصنيف عام مبدئي لقلّة المؤشرات النصية';

  const matchedAuthor = KNOWN_AUTHORS.find((a) =>
    authorNorm.includes(normalizeArabic(a.match))
  );

  if (matchedAuthor) {
    categoryKey = matchedAuthor.categoryKey;
    deweyCode = matchedAuthor.deweyCode;
    confidence = 93;
    baseReason = `تعرّف آلي على المؤلف (${matchedAuthor.label})`;
  } else {
    // 3. Weighted keyword scoring across category catalog
    let bestKey = 'general';
    let bestScore = 0;
    let bestKeyword = '';

    for (const cat of CATEGORY_CATALOG) {
      if (cat.key === 'general') continue;
      let score = 0;
      let hit = '';
      for (const kw of cat.keywords) {
        const kwNorm = normalizeArabic(kw);
        if (!kwNorm || kwNorm.length < 2) continue;
        if (titleNorm.includes(kwNorm)) {
          score += 14;
          if (!hit) hit = kw;
        }
        if (catsNorm.includes(kwNorm) || tagsNorm.includes(kwNorm)) {
          score += 12;
          if (!hit) hit = kw;
        }
        if (descNorm.includes(kwNorm)) {
          score += 5;
          if (!hit) hit = kw;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestKey = cat.key;
        bestKeyword = hit;
      }
    }

    if (bestScore > 0) {
      categoryKey = bestKey;
      deweyCode = inferDeweySubcode(allNorm, bestKey);
      confidence = Math.min(92, 58 + bestScore * 2);
      const label = getCategoryMeta(bestKey).label;
      baseReason = bestKeyword
        ? `تطابق مع تصنيف «${label}» (مؤشر: ${bestKeyword})`
        : `تطابق مع تصنيف «${label}»`;
    }
  }

  // Honour AI cover-scan hint if provided (below explicit user placement rules & Dewey override)
  if (input.aiHint) {
    const validCat = input.aiHint.categoryKey
      ? CATEGORY_CATALOG.find((c) => c.key === input.aiHint!.categoryKey)
      : undefined;
    if (validCat) {
      categoryKey = validCat.key;
    }
    if (input.aiHint.deweyCode && /^\d{1,3}/.test(input.aiHint.deweyCode.trim())) {
      deweyCode = input.aiHint.deweyCode.trim().slice(0, 12);
    }
    if (typeof input.aiHint.confidence === 'number' && input.aiHint.confidence > 0) {
      confidence = Math.max(confidence, Math.min(97, Math.round(input.aiHint.confidence)));
    }
    if (input.aiHint.reason) {
      baseReason = input.aiHint.reason;
    }
  }

  // Honour explicit Dewey code override if provided
  if (input.deweyOverride && /^\d{1,3}/.test(input.deweyOverride.trim())) {
    deweyCode = input.deweyOverride.trim().slice(0, 12);
    const num = parseDeweyNumber(deweyCode);
    const exactEntry = DEWEY_TABLE.find(
      (d) => d.code === deweyCode.slice(0, 3)
    );
    if (exactEntry) {
      categoryKey = exactEntry.categoryKey;
      baseReason = `حسب رمز ديوي العشري ${deweyCode} (${exactEntry.label})`;
    } else {
      const rangeCat = CATEGORY_CATALOG.find(
        (c) => c.key !== 'general' && num >= c.deweyRange[0] && num <= c.deweyRange[1]
      );
      if (rangeCat) categoryKey = rangeCat.key;
      baseReason = `حسب رمز ديوي العشري ${deweyCode}`;
    }
    confidence = 96;
  }

  // Also check category placement rule now that categoryKey & deweyCode are resolved
  if (!matchedRule) {
    for (const rule of input.rules) {
      if (rule.matchType === 'category' && rule.matchValue === categoryKey) {
        matchedRule = rule;
        break;
      }
      if (
        rule.matchType === 'dewey_prefix' &&
        deweyCode.startsWith(rule.matchValue.trim())
      ) {
        matchedRule = rule;
        break;
      }
    }
  }

  const shelfPick = chooseShelfForClassification(
    categoryKey,
    deweyCode,
    allNorm,
    input.shelves,
    input.books,
    input.mode,
    matchedRule,
    input.excludeBookId
  );

  const catMeta = getCategoryMeta(categoryKey);
  const finalConfidence = matchedRule ? 98 : confidence;
  const finalReason = shelfPick.reasonSuffix
    ? shelfPick.reasonSuffix
    : input.mode === 'dewey'
    ? `تصنيف ديوي ${deweyCode}: ${getDeweyLabel(deweyCode)}`
    : baseReason;

  return {
    categoryKey,
    categoryLabel: catMeta.label,
    deweyCode,
    deweyLabel: getDeweyLabel(deweyCode),
    shelfId: shelfPick.shelf?.id || '',
    shelfName: shelfPick.shelf?.name || 'غير محدّد',
    cabinetName: shelfPick.shelf?.cabinetName || '',
    room: shelfPick.shelf?.room || '',
    positionInShelf: shelfPick.positionInShelf,
    confidence: finalConfidence,
    reason: finalReason,
    isShelfFull: shelfPick.isFull,
    alternativeShelfId: shelfPick.alternative?.id || '',
    alternativeShelfName: shelfPick.alternative?.name || '',
  };
}

export function computeAutoReorganizePlan(
  books: Book[],
  shelves: Shelf[],
  rules: PlacementRule[],
  defaultMode: ClassificationMode
): ReorgMove[] {
  const shelfMap = new Map(shelves.map((s) => [s.id, s]));
  const moves: ReorgMove[] = [];

  for (const book of books) {
    if (book.readingStatus === 'wishlist') continue;
    // Never move manually pinned books!
    if (book.placementLocked) continue;

    const effectiveMode: ClassificationMode =
      book.classificationMode === 'manual' ? defaultMode : book.classificationMode;

    const suggestion = classifyBook({
      title: book.title,
      author: book.author,
      description: book.description,
      tags: book.tags,
      deweyOverride: effectiveMode === 'dewey' ? book.deweyCode : undefined,
      mode: effectiveMode === 'manual' ? 'auto' : effectiveMode,
      shelves,
      books,
      rules,
      excludeBookId: book.id,
    });

    if (suggestion.shelfId && suggestion.shelfId !== book.shelfId) {
      const fromShelf = shelfMap.get(book.shelfId);
      const toShelf = shelfMap.get(suggestion.shelfId);
      if (!toShelf) continue;

      moves.push({
        bookId: book.id,
        bookTitle: book.title,
        bookAuthor: book.author,
        fromShelfId: book.shelfId,
        fromShelfName: fromShelf?.name || 'بدون رف',
        toShelfId: suggestion.shelfId,
        toShelfName: toShelf.name,
        newCategoryKey: suggestion.categoryKey,
        newCategoryLabel: suggestion.categoryLabel,
        newDeweyCode: suggestion.deweyCode,
        newPosition: suggestion.positionInShelf,
        confidence: suggestion.confidence,
        reason: suggestion.reason,
      });
    }
  }

  return moves;
}
