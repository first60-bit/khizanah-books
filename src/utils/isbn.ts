const ARABIC_INDIC_MAP: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};

export function toAsciiDigits(raw: string): string {
  return String(raw || '').replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_INDIC_MAP[ch] ?? ch);
}

export function normalizeIsbn(raw: string): string {
  return toAsciiDigits(raw)
    .toUpperCase()
    .replace(/ISBN(?:[-\s:]*(?:10|13))?/g, '')
    .replace(/[^0-9X]/g, '')
    .trim();
}

export function isValidIsbn10(raw: string): boolean {
  const isbn = normalizeIsbn(raw);
  if (!/^\d{9}[\dX]$/.test(isbn)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i += 1) {
    const ch = isbn[i];
    const value = ch === 'X' ? 10 : Number(ch);
    sum += value * (10 - i);
  }
  return sum % 11 === 0;
}

export function isValidIsbn13(raw: string): boolean {
  const isbn = normalizeIsbn(raw);
  if (!/^(?:978|979)\d{10}$/.test(isbn)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(isbn[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return check === Number(isbn[12]);
}

export function isbn10To13(raw: string): string {
  const isbn10 = normalizeIsbn(raw);
  if (!isValidIsbn10(isbn10)) return '';
  const body = `978${isbn10.slice(0, 9)}`;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(body[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return `${body}${check}`;
}

export interface IsbnValidationResult {
  isIsbnAttempt: boolean;
  valid: boolean;
  normalized: string;
  format?: 'ISBN-10' | 'ISBN-13';
  error?: string;
}

export function validateIsbnInput(raw: string): IsbnValidationResult {
  const trimmed = String(raw || '').trim();
  const hasIsbnPrefix = /^isbn\b/i.test(trimmed);
  const ascii = toAsciiDigits(trimmed).replace(/[\s\-–—:]/g, '');
  const stripped = normalizeIsbn(trimmed);

  const looksLikeOnlyIsbnChars =
    stripped.length >= 8 &&
    stripped.length <= 15 &&
    /^\d+X?$/.test(stripped) &&
    (hasIsbnPrefix || /^\d+X?$/i.test(ascii));

  if (!hasIsbnPrefix && !looksLikeOnlyIsbnChars) {
    return { isIsbnAttempt: false, valid: false, normalized: stripped };
  }

  if (isValidIsbn13(stripped)) {
    return {
      isIsbnAttempt: true,
      valid: true,
      normalized: stripped,
      format: 'ISBN-13',
    };
  }

  if (isValidIsbn10(stripped)) {
    return {
      isIsbnAttempt: true,
      valid: true,
      normalized: stripped,
      format: 'ISBN-10',
    };
  }

  return {
    isIsbnAttempt: true,
    valid: false,
    normalized: stripped,
    error: 'رقم ISBN غير صحيح — تحقق من الأرقام وخانة التحقق (يجب أن يكون 10 أو 13 رقماً صحيحاً).',
  };
}
