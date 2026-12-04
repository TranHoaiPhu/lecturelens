// Vietnamese-aware text utilities: normalisation, diacritic folding,
// tokenisation and sentence splitting with exact character offsets.

export function nfc(s: string): string {
  return s.normalize('NFC');
}

/** Remove Vietnamese diacritics so "cay nhi phan" matches "cây nhị phân". */
export function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFC');
}

// Function words that carry little retrieval signal. Matched on the exact
// (accented) lowercase form so that e.g. "lá" (leaf) is NOT dropped like "là".
const STOP = new Set(
  (
    'là và của các có cho được trong một những khi thì này đó với để ta ra vào từ theo hoặc nếu nên ' +
    'gì nào như thế sao vì bằng cả đều rồi mà lại cũng đã sẽ đang bị bởi về hay hãy tại trên dưới ' +
    'người ở chỉ còn rất nhiều ít mỗi mọi nhau thường gọi tức nghĩa cái việc sự không ' +
    'what is are the of a an and or to in on for how why which does do with by be it its as at from that this'
  ).split(/\s+/),
);

export function isStop(tok: string): boolean {
  return STOP.has(tok);
}

const TOKEN_RE = /[\p{L}\p{N}]+/gu;

/** Lowercased word tokens (syllables for Vietnamese) without stopwords. */
export function words(s: string): string[] {
  const out: string[] = [];
  for (const m of nfc(s).toLowerCase().matchAll(TOKEN_RE)) {
    if (!isStop(m[0])) out.push(m[0]);
  }
  return out;
}

/**
 * Retrieval terms: folded unigrams plus folded bigrams of adjacent syllables
 * (Vietnamese compounds like "sắp xếp", "ngăn xếp" are two syllables).
 * Bigrams are built over the full token stream so stopwords break compounds.
 */
export function terms(s: string): string[] {
  const all = [...nfc(s).toLowerCase().matchAll(TOKEN_RE)].map((m) => m[0]);
  const out: string[] = [];
  for (let i = 0; i < all.length; i++) {
    const t = all[i];
    if (isStop(t)) continue;
    const f = fold(t);
    out.push(f);
    const n = all[i + 1];
    if (n && !isStop(n)) out.push(f + '_' + fold(n));
  }
  return out;
}

export interface Span {
  text: string;
  start: number;
  end: number;
}

/**
 * Split into sentences, returning exact offsets into the input so that
 * citations always quote verbatim text. A sentence ends at . ! ? or a newline
 * followed by an uppercase letter / digit / end of text. Decimal commas and
 * "O(n log n)" style expressions are left intact.
 */
export function sentences(s: string): Span[] {
  const out: Span[] = [];
  let start = 0;
  const push = (a: number, b: number) => {
    const raw = s.slice(a, b);
    const lead = raw.length - raw.trimStart().length;
    const t = raw.trim();
    if (t.length > 1) out.push({ text: t, start: a + lead, end: a + lead + t.length });
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\n') {
      push(start, i);
      start = i + 1;
    } else if ((c === '.' || c === '!' || c === '?') && (i + 1 === s.length || /\s/.test(s[i + 1]))) {
      // keep "A." option labels and initials attached to what follows
      const before = s.slice(Math.max(0, i - 2), i);
      if (/(^|\s)\p{L}$/u.test(before)) continue;
      push(start, i + 1);
      start = i + 1;
    }
  }
  push(start, s.length);
  return out;
}

export function clamp(x: number, a: number, b: number) {
  return Math.max(a, Math.min(b, x));
}
