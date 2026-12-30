import {
  CATEGORY_CATALOG,
  DEWEY_TABLE,
  getCategoryMeta,
  getDeweyLabel,
} from '../data/deweyCatalog.js';
import { normalizeIsbn } from '../utils/isbn.js';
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

export function hasWholeTerm(normalizedText: string, term: string): boolean {
  const t = normalizeArabic(term);
  if (!t || !normalizedText) return false;
  const padded = ` ${normalizedText} `;
  if (padded.includes(` ${t} `)) return true;
  if (!t.startsWith('ال') && t.length >= 3 && /[\u0600-\u06FF]/.test(t)) {
    if (padded.includes(` ال${t} `)) return true;
  }
  return false;
}

interface KnownEntry {
  match: string;
  categoryKey: string;
  deweyCode: string;
  label: string;
}

const KNOWN_TITLES: KnownEntry[] = [
  // الفقه وأصوله
  { match: 'كشاف القناع', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الحنبلي' },
  { match: 'الاقناع في فقه الامام احمد', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الحنبلي' },
  { match: 'الاقناع', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الإسلامي' },
  { match: 'الروض المربع', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الحنبلي' },
  { match: 'زاد المستقنع', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الحنبلي' },
  { match: 'منتهي الارادات', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الحنبلي' },
  { match: 'الانصاف', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الحنبلي' },
  { match: 'المغني', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه المقارن والحنبلي' },
  { match: 'المجموع شرح المهذب', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الشافعي' },
  { match: 'روضه الطالبين', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الشافعي' },
  { match: 'المدونه', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه المالكي' },
  { match: 'مختصر خليل', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه المالكي' },
  { match: 'بدائع الصنائع', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الحنفي' },
  { match: 'حاشيه ابن عابدين', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الحنفي' },
  { match: 'رد المحتار', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الحنفي' },
  { match: 'نيل الاوطار', categoryKey: 'fiqh', deweyCode: '215', label: 'فقه الحديث' },
  { match: 'سبل السلام', categoryKey: 'fiqh', deweyCode: '215', label: 'فقه الحديث' },
  { match: 'الموافقات', categoryKey: 'fiqh', deweyCode: '216', label: 'أصول الفقه والمقاصد' },
  { match: 'الاحكام في اصول الاحكام', categoryKey: 'fiqh', deweyCode: '216', label: 'أصول الفقه' },
  { match: 'مجموع الفتاوي', categoryKey: 'fiqh', deweyCode: '219', label: 'الفتاوى والموسوعات الفقهية' },
  { match: 'الشرح الممتع', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الإسلامي' },
  { match: 'الملخص الفقهي', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الإسلامي' },
  // الحديث الشريف
  { match: 'رياض الصالحين', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث الشريف والآداب' },
  { match: 'فتح الباري', categoryKey: 'hadith', deweyCode: '213', label: 'شرح صحيح البخاري' },
  { match: 'بلوغ المرام', categoryKey: 'hadith', deweyCode: '213', label: 'أحاديث الأحكام' },
  { match: 'عمده الاحكام', categoryKey: 'hadith', deweyCode: '213', label: 'أحاديث الأحكام' },
  { match: 'الاربعين النوويه', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث الشريف' },
  { match: 'الاربعون النوويه', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث الشريف' },
  { match: 'صحيح البخاري', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث الشريف' },
  { match: 'صحيح مسلم', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث الشريف' },
  { match: 'تيسير مصطلح الحديث', categoryKey: 'hadith', deweyCode: '213', label: 'مصطلح الحديث' },
  { match: 'نخبه الفكر', categoryKey: 'hadith', deweyCode: '213', label: 'مصطلح الحديث' },
  // التفسير وعلوم القرآن
  { match: 'اضواء البيان', categoryKey: 'quran_tafsir', deweyCode: '212', label: 'التفسير' },
  { match: 'التحرير والتنوير', categoryKey: 'quran_tafsir', deweyCode: '212', label: 'التفسير' },
  { match: 'الجامع لاحكام القران', categoryKey: 'quran_tafsir', deweyCode: '212', label: 'التفسير' },
  { match: 'الاتقان في علوم القران', categoryKey: 'quran_tafsir', deweyCode: '211', label: 'علوم القرآن' },
  { match: 'البرهان في علوم القران', categoryKey: 'quran_tafsir', deweyCode: '211', label: 'علوم القرآن' },
  { match: 'تيسير الكريم الرحمن', categoryKey: 'quran_tafsir', deweyCode: '212', label: 'التفسير' },
  { match: 'مباحث في علوم القران', categoryKey: 'quran_tafsir', deweyCode: '211', label: 'علوم القرآن' },
  // العقيدة
  { match: 'العقيده الواسطيه', categoryKey: 'aqeedah', deweyCode: '214', label: 'العقيدة وأصول الدين' },
  { match: 'العقيده الطحاويه', categoryKey: 'aqeedah', deweyCode: '214', label: 'العقيدة وأصول الدين' },
  { match: 'معارج القبول', categoryKey: 'aqeedah', deweyCode: '214', label: 'العقيدة وأصول الدين' },
  { match: 'كتاب التوحيد', categoryKey: 'aqeedah', deweyCode: '214', label: 'العقيدة والتوحيد' },
  // التزكية والسيرة
  { match: 'مدارج السالكين', categoryKey: 'tazkiyah', deweyCode: '217', label: 'التزكية والسلوك' },
  { match: 'الداء والدواء', categoryKey: 'tazkiyah', deweyCode: '217', label: 'التزكية والرقائق' },
  { match: 'احياء علوم الدين', categoryKey: 'tazkiyah', deweyCode: '217', label: 'التزكية والأخلاق' },
  { match: 'الرحيق المختوم', categoryKey: 'tazkiyah', deweyCode: '218', label: 'السيرة النبوية' },
  { match: 'زاد المعاد', categoryKey: 'tazkiyah', deweyCode: '218', label: 'السيرة النبوية والهدي' },
  { match: 'صيد الخاطر', categoryKey: 'tazkiyah', deweyCode: '217', label: 'الرقائق والخواطر' },
  // اللغة العربية والنحو
  { match: 'شرح ابن عقيل', categoryKey: 'language', deweyCode: '415', label: 'النحو والصرف' },
  { match: 'الفيه ابن مالك', categoryKey: 'language', deweyCode: '415', label: 'النحو والصرف' },
  { match: 'قطر الندي', categoryKey: 'language', deweyCode: '415', label: 'النحو العربي' },
  { match: 'شذور الذهب', categoryKey: 'language', deweyCode: '415', label: 'النحو العربي' },
  { match: 'مغني اللبيب', categoryKey: 'language', deweyCode: '415', label: 'النحو والإعراب' },
  { match: 'اوضح المسالك', categoryKey: 'language', deweyCode: '415', label: 'النحو والصرف' },
  { match: 'الاجروميه', categoryKey: 'language', deweyCode: '415', label: 'النحو العربي' },
  { match: 'لسان العرب', categoryKey: 'language', deweyCode: '413', label: 'المعاجم العربية' },
  { match: 'القاموس المحيط', categoryKey: 'language', deweyCode: '413', label: 'المعاجم العربية' },
  { match: 'معاني النحو', categoryKey: 'language', deweyCode: '415', label: 'النحو العربي' },
  { match: 'جامع الدروس العربيه', categoryKey: 'language', deweyCode: '415', label: 'النحو والصرف' },
  // التاريخ والتراجم
  { match: 'سير اعلام النبلاء', categoryKey: 'history', deweyCode: '920', label: 'التراجم والأعلام' },
  { match: 'البدايه والنهايه', categoryKey: 'history', deweyCode: '956', label: 'التاريخ الإسلامي' },
  { match: 'الكامل في التاريخ', categoryKey: 'history', deweyCode: '956', label: 'التاريخ الإسلامي' },
  { match: 'مقدمه ابن خلدون', categoryKey: 'history', deweyCode: '900', label: 'التاريخ والعمران' },
];

const KNOWN_AUTHORS: KnownEntry[] = [
  // الفقه وأصوله
  { match: 'منصور بن يونس البهوتي', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الحنبلي' },
  { match: 'البهوتي', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الحنبلي' },
  { match: 'ابن قدامه', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الإسلامي' },
  { match: 'المرداوي', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الحنبلي' },
  { match: 'ابن مفلح', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الحنبلي' },
  { match: 'الحجاوي', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الحنبلي' },
  { match: 'ابن النجار', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الحنبلي' },
  { match: 'الشافعي', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه والأصول' },
  { match: 'الخطيب الشربيني', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الشافعي' },
  { match: 'الرملي', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الشافعي' },
  { match: 'ابن حجر الهيتمي', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الشافعي' },
  { match: 'الماوردي', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه والسياسة الشرعية' },
  { match: 'الجويني', categoryKey: 'fiqh', deweyCode: '216', label: 'أصول الفقه' },
  { match: 'السبكي', categoryKey: 'fiqh', deweyCode: '216', label: 'أصول الفقه' },
  { match: 'الشيرازي', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الشافعي' },
  { match: 'مالك بن انس', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه والحديث' },
  { match: 'سحنون', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه المالكي' },
  { match: 'خليل بن اسحاق', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه المالكي' },
  { match: 'القرافي', categoryKey: 'fiqh', deweyCode: '216', label: 'أصول الفقه والقواعد' },
  { match: 'الدردير', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه المالكي' },
  { match: 'الدسوقي', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه المالكي' },
  { match: 'الحطاب', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه المالكي' },
  { match: 'ابن رشد', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه المقارن' },
  { match: 'الكاساني', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الحنفي' },
  { match: 'السرخسي', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الحنفي' },
  { match: 'ابن الهمام', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الحنفي' },
  { match: 'ابن عابدين', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الحنفي' },
  { match: 'الزيلعي', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الحنفي' },
  { match: 'ابن نجيم', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه والقواعد' },
  { match: 'ابن حزم', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه والظاهرية' },
  { match: 'الشوكاني', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه والأصول' },
  { match: 'الصنعاني', categoryKey: 'fiqh', deweyCode: '215', label: 'فقه الحديث' },
  { match: 'الشاطبي', categoryKey: 'fiqh', deweyCode: '216', label: 'أصول الفقه والمقاصد' },
  { match: 'الامدي', categoryKey: 'fiqh', deweyCode: '216', label: 'أصول الفقه' },
  { match: 'ابن عثيمين', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه والعقيدة' },
  { match: 'ابن باز', categoryKey: 'fiqh', deweyCode: '219', label: 'الفتاوى والعقيدة' },
  { match: 'الفوزان', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه والعقيدة' },
  { match: 'الزحيلي', categoryKey: 'fiqh', deweyCode: '215', label: 'الفقه الإسلامي' },
  { match: 'عبد الكريم زيدان', categoryKey: 'fiqh', deweyCode: '216', label: 'أصول الفقه' },
  { match: 'جاسر العودة', categoryKey: 'fiqh', deweyCode: '216', label: 'مقاصد الشريعة' },
  // التفسير وعلوم القرآن
  { match: 'ابن كثير', categoryKey: 'quran_tafsir', deweyCode: '212', label: 'التفسير والتاريخ' },
  { match: 'الطبري', categoryKey: 'quran_tafsir', deweyCode: '212', label: 'التفسير والتاريخ' },
  { match: 'القرطبي', categoryKey: 'quran_tafsir', deweyCode: '212', label: 'التفسير' },
  { match: 'البغوي', categoryKey: 'quran_tafsir', deweyCode: '212', label: 'التفسير والحديث' },
  { match: 'السعدي', categoryKey: 'quran_tafsir', deweyCode: '212', label: 'التفسير' },
  { match: 'الشنقيطي', categoryKey: 'quran_tafsir', deweyCode: '212', label: 'التفسير والأصول' },
  { match: 'ابن عاشور', categoryKey: 'quran_tafsir', deweyCode: '212', label: 'التفسير والمقاصد' },
  { match: 'الرازي', categoryKey: 'quran_tafsir', deweyCode: '212', label: 'التفسير' },
  { match: 'البيضاوي', categoryKey: 'quran_tafsir', deweyCode: '212', label: 'التفسير' },
  { match: 'الالوسي', categoryKey: 'quran_tafsir', deweyCode: '212', label: 'التفسير' },
  { match: 'السيوطي', categoryKey: 'quran_tafsir', deweyCode: '211', label: 'علوم القرآن والحديث' },
  { match: 'الزركشي', categoryKey: 'quran_tafsir', deweyCode: '211', label: 'علوم القرآن والأصول' },
  { match: 'ابن عطيه', categoryKey: 'quran_tafsir', deweyCode: '212', label: 'التفسير' },
  { match: 'الشعراوي', categoryKey: 'quran_tafsir', deweyCode: '212', label: 'التفسير' },
  { match: 'مناع القطان', categoryKey: 'quran_tafsir', deweyCode: '211', label: 'علوم القرآن' },
  { match: 'مساعد الطيار', categoryKey: 'quran_tafsir', deweyCode: '211', label: 'علوم القرآن والتفسير' },
  // الحديث الشريف
  { match: 'ابن عبد البر', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث والفقه' },
  { match: 'البخاري', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث الشريف' },
  { match: 'مسلم', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث الشريف' },
  { match: 'ابو داود', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث الشريف' },
  { match: 'الترمذي', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث الشريف' },
  { match: 'النسائي', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث الشريف' },
  { match: 'ابن ماجه', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث الشريف' },
  { match: 'احمد بن حنبل', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث والسنة' },
  { match: 'النووي', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث والفقه' },
  { match: 'ابن حجر', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث الشريف' },
  { match: 'ابن رجب', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث والرقائق' },
  { match: 'العيني', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث الشريف' },
  { match: 'المناوي', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث الشريف' },
  { match: 'السندي', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث الشريف' },
  { match: 'الالباني', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث الشريف' },
  { match: 'ابن الصلاح', categoryKey: 'hadith', deweyCode: '213', label: 'مصطلح الحديث' },
  { match: 'السخاوي', categoryKey: 'hadith', deweyCode: '213', label: 'مصطلح الحديث والتراجم' },
  { match: 'ابن دقيق العيد', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث والفقه' },
  { match: 'الخطابي', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث واللغة' },
  { match: 'الطريفي', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث والفقه' },
  { match: 'الحويني', categoryKey: 'hadith', deweyCode: '213', label: 'الحديث' },
  { match: 'محمود الطحان', categoryKey: 'hadith', deweyCode: '213', label: 'مصطلح الحديث' },
  // العقيدة وأصول الدين
  { match: 'ابن تيميه', categoryKey: 'aqeedah', deweyCode: '214', label: 'العقيدة والفقه' },
  { match: 'ابن ابي العز', categoryKey: 'aqeedah', deweyCode: '214', label: 'العقيدة' },
  { match: 'محمد بن عبد الوهاب', categoryKey: 'aqeedah', deweyCode: '214', label: 'العقيدة والتوحيد' },
  { match: 'حافظ الحكمي', categoryKey: 'aqeedah', deweyCode: '214', label: 'العقيدة' },
  { match: 'السفاريني', categoryKey: 'aqeedah', deweyCode: '214', label: 'العقيدة' },
  { match: 'اللالكائي', categoryKey: 'aqeedah', deweyCode: '214', label: 'العقيدة وأصول السنة' },
  { match: 'الاجري', categoryKey: 'aqeedah', deweyCode: '214', label: 'العقيدة والآداب' },
  { match: 'الطحاوي', categoryKey: 'aqeedah', deweyCode: '214', label: 'العقيدة' },
  // التزكية والسيرة
  { match: 'ابن القيم', categoryKey: 'tazkiyah', deweyCode: '217', label: 'التزكية والرقائق والفقه' },
  { match: 'الغزالي', categoryKey: 'tazkiyah', deweyCode: '217', label: 'التزكية والفكر' },
  { match: 'محمد الغزالي', categoryKey: 'tazkiyah', deweyCode: '217', label: 'الدعوة والفكر الإسلامي' },
  { match: 'ابن الجوزي', categoryKey: 'tazkiyah', deweyCode: '217', label: 'التزكية والوعظ' },
  { match: 'المحاسبي', categoryKey: 'tazkiyah', deweyCode: '217', label: 'التزكية والرقائق' },
  { match: 'المباركفوري', categoryKey: 'tazkiyah', deweyCode: '218', label: 'السيرة النبوية' },
  { match: 'ابن هشام الانصاري', categoryKey: 'language', deweyCode: '415', label: 'النحو والصرف' },
  { match: 'ابن هشام', categoryKey: 'tazkiyah', deweyCode: '218', label: 'السيرة النبوية' },
  { match: 'ابن اسحاق', categoryKey: 'tazkiyah', deweyCode: '218', label: 'السيرة النبوية' },
  { match: 'السهيلي', categoryKey: 'tazkiyah', deweyCode: '218', label: 'السيرة النبوية' },
  { match: 'السكران', categoryKey: 'tazkiyah', deweyCode: '217', label: 'التزكية والفكر' },
  { match: 'احمد خيري العمري', categoryKey: 'tazkiyah', deweyCode: '217', label: 'الفكر الإسلامي' },
  // الفكر والفلسفة
  { match: 'مالك بن نبي', categoryKey: 'philosophy', deweyCode: '189', label: 'الفكر والحضارة' },
  { match: 'المسيري', categoryKey: 'philosophy', deweyCode: '100', label: 'الفكر والفلسفة' },
  { match: 'مصطفي محمود', categoryKey: 'philosophy', deweyCode: '100', label: 'الفكر والعلم والإيمان' },
  // التاريخ والسير
  { match: 'ابن خلدون', categoryKey: 'history', deweyCode: '900', label: 'التاريخ والعمران' },
  { match: 'الذهبي', categoryKey: 'history', deweyCode: '920', label: 'التراجم والتاريخ' },
  { match: 'ابن الاثير', categoryKey: 'history', deweyCode: '956', label: 'التاريخ الإسلامي' },
  { match: 'ابن سعد', categoryKey: 'history', deweyCode: '920', label: 'التراجم والطبقات' },
  { match: 'الخطيب البغدادي', categoryKey: 'history', deweyCode: '920', label: 'التاريخ والتراجم' },
  { match: 'ابن خلكان', categoryKey: 'history', deweyCode: '920', label: 'التراجم' },
  { match: 'الصفدي', categoryKey: 'history', deweyCode: '920', label: 'التراجم' },
  { match: 'المقريزي', categoryKey: 'history', deweyCode: '956', label: 'التاريخ والخطط' },
  { match: 'الزركلي', categoryKey: 'history', deweyCode: '920', label: 'الأعلام والتراجم' },
  { match: 'ياقوت الحموي', categoryKey: 'history', deweyCode: '910', label: 'البلدان والجغرافيا' },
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
  // اللغة العربية والنحو
  { match: 'ابن عقيل', categoryKey: 'language', deweyCode: '415', label: 'النحو والصرف' },
  { match: 'ابن مالك', categoryKey: 'language', deweyCode: '415', label: 'النحو والصرف' },
  { match: 'سيبويه', categoryKey: 'language', deweyCode: '415', label: 'النحو العربي' },
  { match: 'ابن جني', categoryKey: 'language', deweyCode: '410', label: 'فقه اللغة' },
  { match: 'الجرجاني', categoryKey: 'language', deweyCode: '414', label: 'البلاغة العربية' },
  { match: 'السكاكي', categoryKey: 'language', deweyCode: '414', label: 'البلاغة العربية' },
  { match: 'ابن منظور', categoryKey: 'language', deweyCode: '413', label: 'المعاجم العربية' },
  { match: 'الفيروزابادي', categoryKey: 'language', deweyCode: '413', label: 'المعاجم العربية' },
  { match: 'الجوهري', categoryKey: 'language', deweyCode: '413', label: 'المعاجم العربية' },
  { match: 'الزبيدي', categoryKey: 'language', deweyCode: '413', label: 'المعاجم العربية' },
  { match: 'ابن فارس', categoryKey: 'language', deweyCode: '413', label: 'المعاجم وفقه اللغة' },
  { match: 'ابن اجروم', categoryKey: 'language', deweyCode: '415', label: 'النحو العربي' },
  { match: 'الاشموني', categoryKey: 'language', deweyCode: '415', label: 'النحو والصرف' },
  { match: 'عباس حسن', categoryKey: 'language', deweyCode: '415', label: 'النحو الوافي' },
  { match: 'مصطفي الغلاييني', categoryKey: 'language', deweyCode: '415', label: 'النحو والصرف' },
  { match: 'فاضل السامرائي', categoryKey: 'language', deweyCode: '414', label: 'النحو والبلاغة' },
  { match: 'الزجاج', categoryKey: 'language', deweyCode: '415', label: 'النحو واللغة' },
  { match: 'بكر ابو زيد', categoryKey: 'language', deweyCode: '410', label: 'اللغة والأدب والطلب' },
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
  { match: 'عبدالله الغذامي', categoryKey: 'literature', deweyCode: '810', label: 'النقد الأدبي' },
  { match: 'محمود شاكر', categoryKey: 'literature', deweyCode: '810', label: 'الأدب واللغة' },
  { match: 'سعود السنعوسي', categoryKey: 'literature', deweyCode: '813', label: 'الرواية العربية' },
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
];

function inferDeweySubcode(normalizedAll: string, categoryKey: string): string {
  const deweyRules: Array<{ categoryKey: string; code: string; terms: string[] }> = [
    { categoryKey: 'quran_tafsir', code: '211', terms: ['علوم القران', 'تجويد', 'قراءات', 'اسباب النزول'] },
    { categoryKey: 'quran_tafsir', code: '212', terms: ['تفسير', 'معاني القران', 'تدبر'] },
    { categoryKey: 'hadith', code: '213', terms: ['حديث', 'مصطلح الحديث', 'صحيح', 'سنن', 'رياض الصالحين', 'الاربعين', 'الاربعون', 'مسند'] },
    { categoryKey: 'aqeedah', code: '214', terms: ['عقيده', 'توحيد', 'ايمان', 'الاسماء الحسني', 'واسطيه', 'طحاويه'] },
    { categoryKey: 'fiqh', code: '216', terms: ['اصول الفقه', 'مقاصد الشريعه', 'قواعد فقهيه'] },
    { categoryKey: 'fiqh', code: '219', terms: ['فتاوي', 'مجموع الفتاوي'] },
    { categoryKey: 'fiqh', code: '215', terms: ['فقه', 'الاحكام', 'المغني', 'المجموع', 'طهاره', 'صلاه', 'زكاه', 'صيام', 'بيوع'] },
    { categoryKey: 'tazkiyah', code: '218', terms: ['سيره', 'الرحيق المختوم', 'نبويه', 'غزوات', 'شمائل'] },
    { categoryKey: 'tazkiyah', code: '217', terms: ['تزكيه', 'رقائق', 'الداء والدواء', 'مدارج', 'القلوب', 'الاذكار', 'دعاء', 'احياء علوم'] },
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

function resolveFromDewey(rawCode: string): { categoryKey: string; deweyCode: string } | null {
  const clean = String(rawCode || '').trim();
  const m = clean.match(/^(\d{1,3})/);
  if (!m) return null;
  const padded = m[1].padEnd(3, '0').slice(0, 3);
  const num = parseDeweyNumber(padded);
  const exactEntry = DEWEY_TABLE.find((d) => d.code === padded);
  if (exactEntry) {
    return { categoryKey: exactEntry.categoryKey, deweyCode: padded };
  }
  const rangeCat = CATEGORY_CATALOG.find(
    (c) => c.key !== 'general' && c.key !== 'islamic' && num >= c.deweyRange[0] && num <= c.deweyRange[1]
  ) || CATEGORY_CATALOG.find(
    (c) => c.key !== 'general' && num >= c.deweyRange[0] && num <= c.deweyRange[1]
  );
  if (rangeCat) {
    return { categoryKey: rangeCat.key, deweyCode: padded };
  }
  return { categoryKey: 'general', deweyCode: padded };
}

export function getShelfUsedVolumes(
  shelfId: string,
  books: Book[],
  excludeBookId?: string
): number {
  let total = 0;
  for (const b of books) {
    if (b.readingStatus === 'wishlist') continue;
    if (excludeBookId && b.id === excludeBookId) continue;
    if (b.shelfId !== shelfId) continue;
    total += Math.max(1, Math.round(b.volumeCount || 1));
  }
  return total;
}

export function getShelfNeighbors(
  shelfId: string,
  deweyCode: string,
  title: string,
  books: Book[],
  excludeBookId?: string
): { prevBookTitle: string; nextBookTitle: string; nextPosition: number } {
  const shelfBooks = books
    .filter(
      (b) =>
        b.shelfId === shelfId &&
        b.readingStatus !== 'wishlist' &&
        (!excludeBookId || b.id !== excludeBookId)
    )
    .sort(
      (a, b) =>
        (a.deweyCode || '999').localeCompare(b.deweyCode || '999') ||
        (a.positionInShelf || 0) - (b.positionInShelf || 0) ||
        a.title.localeCompare(b.title, 'ar')
    );

  const maxPos = shelfBooks.reduce(
    (max, b) => Math.max(max, Math.round(b.positionInShelf || 0)),
    0
  );

  let insertIdx = shelfBooks.length;
  for (let i = 0; i < shelfBooks.length; i += 1) {
    const cmp =
      (deweyCode || '999').localeCompare(shelfBooks[i].deweyCode || '999') ||
      title.localeCompare(shelfBooks[i].title, 'ar');
    if (cmp < 0) {
      insertIdx = i;
      break;
    }
  }

  return {
    prevBookTitle: insertIdx > 0 ? shelfBooks[insertIdx - 1].title : '',
    nextBookTitle: insertIdx < shelfBooks.length ? shelfBooks[insertIdx].title : '',
    nextPosition: maxPos + 1,
  };
}

export function findDuplicateBooks(
  candidate: { title: string; author?: string; isbn?: string },
  existingBooks: Book[],
  excludeBookId?: string
): Book[] {
  const targetIsbn = normalizeIsbn(candidate.isbn || '');
  const targetTitle = normalizeArabic(candidate.title || '');
  const targetAuthor = normalizeArabic(candidate.author || '');

  return existingBooks.filter((book) => {
    if (excludeBookId && book.id === excludeBookId) return false;
    const bookIsbn = normalizeIsbn(book.isbn || '');
    if (targetIsbn.length >= 10 && bookIsbn && targetIsbn === bookIsbn) {
      return true;
    }
    if (targetTitle.length >= 3) {
      const bookTitle = normalizeArabic(book.title);
      if (bookTitle === targetTitle) {
        const bookAuthor = normalizeArabic(book.author);
        if (!targetAuthor || !bookAuthor || bookAuthor.includes(targetAuthor) || targetAuthor.includes(bookAuthor)) {
          return true;
        }
      }
    }
    return false;
  });
}

function chooseShelfForClassification(
  categoryKey: string,
  deweyCode: string,
  normalizedAll: string,
  title: string,
  incomingVolumes: number,
  shelves: Shelf[],
  books: Book[],
  mode: ClassificationMode,
  matchedRule: PlacementRule | null,
  excludeBookId?: string
): {
  shelf: Shelf | null;
  alternative: Shelf | null;
  isFull: boolean;
  overflowedFrom: Shelf | null;
  positionInShelf: number;
  prevBookTitle: string;
  nextBookTitle: string;
  reasonSuffix: string;
} {
  if (shelves.length === 0) {
    return {
      shelf: null,
      alternative: null,
      isFull: false,
      overflowedFrom: null,
      positionInShelf: 1,
      prevBookTitle: '',
      nextBookTitle: '',
      reasonSuffix: 'لا توجد رفوف مهيّأة بعد',
    };
  }

  const usedVolumesByShelf = new Map<string, number>();
  for (const s of shelves) {
    usedVolumesByShelf.set(s.id, getShelfUsedVolumes(s.id, books, excludeBookId));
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
      const shelfKeywords = (shelf.keywords || []).filter(Boolean);

      const inRange = deweyNum >= shelf.deweyStart && deweyNum <= shelf.deweyEnd;
      if (inRange) {
        score += mode === 'dewey' ? 54 : 32;
        const span = Math.max(1, shelf.deweyEnd - shelf.deweyStart);
        score += Math.max(0, Math.round(20 - span / 50));
      }

      if (shelf.categoryKey === categoryKey) {
        score += mode === 'dewey' ? 22 : 42;
      } else if (
        shelf.categoryKey === 'islamic' &&
        ['quran_tafsir', 'hadith', 'aqeedah', 'fiqh', 'tazkiyah'].includes(categoryKey)
      ) {
        score += 18;
      }

      for (const kw of shelfKeywords) {
        if (kw.length >= 2 && hasWholeTerm(normalizedAll, kw)) {
          score += 16;
        }
      }

      const nameWords = normalizeArabic(shelf.name)
        .split(' ')
        .filter((w) => w.length >= 3 && w !== 'رف');
      for (const word of nameWords) {
        if (hasWholeTerm(normalizedAll, word)) {
          score += 6;
        }
      }

      if (shelf.shelfType === 'physical') {
        score += 3;
      }

      return { shelf, score };
    });

    scored.sort((a, b) => b.score - a.score || a.shelf.sortOrder - b.shelf.sortOrder);
    primaryShelf = scored[0].shelf;
  }

  const primaryUsed = usedVolumesByShelf.get(primaryShelf.id) || 0;
  const primaryCap = Math.max(1, primaryShelf.capacity);
  const isFull = primaryUsed + incomingVolumes > primaryCap;

  let alternative: Shelf | null = null;
  let finalShelf = primaryShelf;
  let overflowedFrom: Shelf | null = null;

  if (isFull) {
    const canFit = (s: Shelf) =>
      (usedVolumesByShelf.get(s.id) || 0) + incomingVolumes <= Math.max(1, s.capacity);

    alternative =
      shelves.find(
        (s) =>
          s.id !== primaryShelf!.id &&
          canFit(s) &&
          (s.categoryKey === categoryKey || (deweyNum >= s.deweyStart && deweyNum <= s.deweyEnd))
      ) ||
      shelves.find((s) => s.id !== primaryShelf!.id && s.shelfType === 'physical' && canFit(s)) ||
      shelves.find((s) => s.id !== primaryShelf!.id && canFit(s)) ||
      null;

    if (alternative) {
      overflowedFrom = primaryShelf;
      finalShelf = alternative;
      reasonSuffix = `امتلاء «${primaryShelf.name}» — امتداد آلي إلى «${alternative.name}»`;
    }
  }

  const neighbors = getShelfNeighbors(finalShelf.id, deweyCode, title, books, excludeBookId);

  return {
    shelf: finalShelf,
    alternative,
    isFull,
    overflowedFrom,
    positionInShelf: neighbors.nextPosition,
    prevBookTitle: neighbors.prevBookTitle,
    nextBookTitle: neighbors.nextBookTitle,
    reasonSuffix,
  };
}

export function classifyBook(input: {
  title: string;
  author: string;
  description?: string;
  categories?: string[];
  tags?: string[];
  volumeCount?: number;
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
  const incomingVolumes = Math.max(1, Math.round(input.volumeCount || 1));

  // 1. Check user-defined placement rules first (highest priority)
  let matchedRule: PlacementRule | null = null;
  for (const rule of input.rules) {
    const valNorm = normalizeArabic(rule.matchValue);
    if (!valNorm) continue;
    if (rule.matchType === 'author' && authorNorm && hasWholeTerm(authorNorm, valNorm)) {
      matchedRule = rule;
      break;
    }
    if (rule.matchType === 'keyword' && hasWholeTerm(allNorm, valNorm)) {
      matchedRule = rule;
      break;
    }
    if (
      rule.matchType === 'dewey_prefix' &&
      input.deweyOverride &&
      input.deweyOverride.trim().startsWith(rule.matchValue.trim())
    ) {
      matchedRule = rule;
      break;
    }
  }

  let categoryKey = 'general';
  let deweyCode = '000';
  let confidence = 45;
  let baseReason = 'تصنيف عام مبدئي لقلّة المؤشرات النصية';

  // 2. Check known classical/famous book titles first
  const matchedTitle = KNOWN_TITLES.find((t) => hasWholeTerm(titleNorm, t.match));
  // 3. Check known author directory (prefer explicit author field, fallback to author mentioned in title)
  const matchedAuthor =
    KNOWN_AUTHORS.find((a) => hasWholeTerm(authorNorm, a.match)) ||
    KNOWN_AUTHORS.find((a) => hasWholeTerm(titleNorm, a.match));

  if (matchedTitle) {
    categoryKey = matchedTitle.categoryKey;
    deweyCode = matchedTitle.deweyCode;
    confidence = 95;
    baseReason = `تعرّف آلي على عنوان كتاب معروف (${matchedTitle.label})`;
  } else if (matchedAuthor) {
    categoryKey = matchedAuthor.categoryKey;
    deweyCode = matchedAuthor.deweyCode;
    confidence = 93;
    baseReason = `تعرّف آلي على المؤلف (${matchedAuthor.label})`;
  } else {
    // 4. Whole-word weighted keyword scoring across category catalog
    let bestKey = 'general';
    let bestScore = 0;
    let bestDistinctHits = 0;
    let bestKeyword = '';

    for (const cat of CATEGORY_CATALOG) {
      if (cat.key === 'general') continue;
      let score = 0;
      let distinctHits = 0;
      let hit = '';
      const seenKw = new Set<string>();
      for (const kw of cat.keywords) {
        const kwNorm = normalizeArabic(kw);
        if (!kwNorm || kwNorm.length < 2 || seenKw.has(kwNorm)) continue;
        seenKw.add(kwNorm);

        let kwMatched = false;
        if (hasWholeTerm(titleNorm, kwNorm)) {
          score += 14;
          kwMatched = true;
        }
        if (hasWholeTerm(catsNorm, kwNorm) || hasWholeTerm(tagsNorm, kwNorm)) {
          score += 12;
          kwMatched = true;
        }
        if (hasWholeTerm(descNorm, kwNorm)) {
          score += 5;
          kwMatched = true;
        }
        if (kwMatched) {
          distinctHits += 1;
          if (!hit) hit = kw;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestDistinctHits = distinctHits;
        bestKey = cat.key;
        bestKeyword = hit;
      }
    }

    if (bestScore > 0) {
      categoryKey = bestKey;
      deweyCode = inferDeweySubcode(allNorm, bestKey);
      // Calibrated confidence: single keyword match stays <= 68% so ambiguous hits are flagged
      confidence =
        bestDistinctHits <= 1
          ? Math.min(68, 56 + Math.round(bestScore / 2))
          : bestDistinctHits === 2
          ? Math.min(84, 68 + Math.round(bestScore / 3))
          : Math.min(92, 74 + Math.round(bestScore / 3));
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
    const resolved = resolveFromDewey(input.deweyOverride);
    if (resolved) {
      deweyCode = input.deweyOverride.trim().slice(0, 12);
      categoryKey = resolved.categoryKey;
      const exactEntry = DEWEY_TABLE.find((d) => d.code === resolved.deweyCode);
      baseReason = exactEntry
        ? `حسب رمز ديوي العشري ${deweyCode} (${exactEntry.label})`
        : `حسب رمز ديوي العشري ${deweyCode}`;
      confidence = 96;
    }
  }

  // Also check category & dewey_prefix placement rules now that categoryKey & deweyCode are resolved
  if (!matchedRule) {
    for (const rule of input.rules) {
      if (rule.matchType === 'category' && rule.matchValue === categoryKey) {
        matchedRule = rule;
        break;
      }
      if (rule.matchType === 'dewey_prefix') {
        const prefix = rule.matchValue.trim();
        if (prefix && deweyCode.startsWith(prefix)) {
          matchedRule = rule;
          break;
        }
      }
    }
  }

  // PlacementRule should also classify when the book is still general/000
  if (matchedRule) {
    if (matchedRule.matchType === 'dewey_prefix' && (categoryKey === 'general' || deweyCode === '000')) {
      const resolved = resolveFromDewey(matchedRule.matchValue);
      if (resolved) {
        categoryKey = resolved.categoryKey;
        deweyCode = resolved.deweyCode;
      }
    }
    const ruleShelf = input.shelves.find((s) => s.id === matchedRule!.targetShelfId);
    if (ruleShelf && (categoryKey === 'general' || deweyCode === '000')) {
      if (ruleShelf.categoryKey && ruleShelf.categoryKey !== 'general') {
        categoryKey = ruleShelf.categoryKey;
      }
      if (deweyCode === '000') {
        if (categoryKey !== 'general') {
          deweyCode = getCategoryMeta(categoryKey).defaultDewey;
        } else if (ruleShelf.deweyStart > 0 || ruleShelf.deweyEnd < 999) {
          deweyCode = String(ruleShelf.deweyStart).padStart(3, '0');
          const resolved = resolveFromDewey(deweyCode);
          if (resolved && categoryKey === 'general') {
            categoryKey = resolved.categoryKey;
          }
        }
      }
    }
  }

  const shelfPick = chooseShelfForClassification(
    categoryKey,
    deweyCode,
    allNorm,
    input.title,
    incomingVolumes,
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
    ...(shelfPick.overflowedFrom
      ? {
          overflowedFromShelfId: shelfPick.overflowedFrom.id,
          overflowedFromShelfName: shelfPick.overflowedFrom.name,
        }
      : {}),
    prevBookTitle: shelfPick.prevBookTitle,
    nextBookTitle: shelfPick.nextBookTitle,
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
    if (book.placementLocked) continue;

    const effectiveMode: ClassificationMode =
      book.classificationMode === 'manual' ? defaultMode : book.classificationMode;

    const suggestion = classifyBook({
      title: book.title,
      author: book.author,
      description: book.description,
      tags: book.tags,
      volumeCount: book.volumeCount,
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
