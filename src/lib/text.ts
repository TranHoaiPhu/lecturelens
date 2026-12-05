// Multilingual text utilities (Vietnamese, English, Spanish, French):
// normalisation, diacritic folding, language detection, light stemming,
// per-language stopwords, tokenisation and sentence splitting with exact offsets.

export type DocLang = 'vi' | 'en' | 'es' | 'fr';

export function nfc(s: string): string {
  return s.normalize('NFC');
}

/** Remove Latin/Vietnamese diacritics so "cay nhi phan" matches "cây nhị phân" and "isotopo" matches "isótopo". */
export function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFC');
}

// Uniquely Vietnamese letters / vowel+tone combinations not used in EN/ES/FR.
const VI_UNIQUE_RE = /[ăđơưạảãấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏõốồổỗộớờởỡợụủũứừửữựỳỷỹ]/i;
const VI_UNIQUE_GLOBAL_RE = /[ăđơưạảãấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏõốồổỗộớờởỡợụủũứừửữựỳỷỹ]/gi;

export function hasVietnameseDiacritics(s: string): boolean {
  return VI_UNIQUE_RE.test(nfc(s));
}

// Per-language function words. Matched on the exact (accented) lowercase form
// so that e.g. Vietnamese "lá" (leaf) is NOT dropped like the copula "là".
const STOP_VI = new Set(
  (
    'là và của các có cho được trong một những khi thì này đó với để ta ra vào từ theo hoặc nếu nên ' +
    'gì nào như thế sao vì bằng cả đều rồi mà lại cũng đã sẽ đang bị bởi về hay hãy tại trên dưới ' +
    'người ở chỉ còn rất nhiều ít mỗi mọi nhau thường gọi tức nghĩa cái việc sự không'
  ).split(/\s+/),
);

const STOP_EN = new Set(
  (
    'a an and are as at be been being by can could did do does doing for from had has have having ' +
    'he her here hers him his how i if in into is it its itself just may me might more most must my ' +
    'no nor not of off on once only or other our ours out over own same she should so some such than ' +
    'that the their theirs them themselves then there these they this those through to too under until ' +
    'up very was we were what when where which while who whom why will with would you your yours'
  ).split(/\s+/),
);

const STOP_ES = new Set(
  (
    'a al algo alguna algunas alguno algunos ante antes así aunque bajo bien cada casi como cómo con ' +
    'contra cual cuál cuales cuáles cuando cuándo cuanto cuantos de del desde donde dónde dos e el él ' +
    'ella ellas ello ellos en entre era eran es esa esas ese eso esos esta está están esta estas este ' +
    'esto estos fue fueron ha han hasta hay la las le les lo los más mas me mi mis mismo misma mismos ' +
    'mucho muchos muy ni no nos o os otra otras otro otros para pero poco por porque pues que qué quien ' +
    'quién quienes se sea sean ser si sí sin sino sobre solo sólo somos son su sus también tan tanto te ' +
    'tiene tienen toda todas todo todos tras tu tus u un una unas uno unos ya y'
  ).split(/\s+/),
);

const STOP_FR = new Set(
  (
    'à ai au aux avec ce ces cette dans de des du elle elles en est et être eu fait il ils je l la le ' +
    'les leur leurs lui ma mais me même mes mon ne nos notre nous on ou où par pas plus pour qu que ' +
    'quel quelle quelles quels qui sa se ses si son sont sur ta te tes toi ton tous tout très tu un une ' +
    'vos votre vous y'
  ).split(/\s+/),
);

export const STOP_BY_LANG: Record<DocLang, Set<string>> = {
  vi: STOP_VI,
  en: STOP_EN,
  es: STOP_ES,
  fr: STOP_FR,
};

// Cross-language stopword union for language-agnostic query matching (e.g. an
// English or Spanish question over a course). Excludes a few short words that
// collide with common Vietnamese content words (e.g. "so" in "so sánh", "sin" in "sin x").
const ALL_STOP = new Set<string>([
  ...STOP_VI,
  ...'what is are the of a an and or to in on for how why which does do did with by be been being it its as at from that this these those was were will would can could should may might have has had not into than then there their they them our your who whom where when while about through over under between such other each both very just also'.split(/\s+/),
  ...'el la los las un una unos unas de del al en por para con como cómo que qué cual cuál cuales cuáles quien quién donde dónde cuando cuándo cuanto cuantos es son está están ser fue hay se su sus este esta estos estas ese esa eso esto pero más mas también muy todo todos toda todas otro otros otra otras entre sobre desde hasta ya así ni lo le les nos y o e u a'.split(/\s+/),
  ...'le les des du au aux est sont dans pour avec une qui sur pas et ou ce cette ces mais plus très être par quel quelle quels quelles comment pourquoi'.split(/\s+/),
]);

export function isStop(tok: string, lang?: DocLang): boolean {
  return lang ? STOP_BY_LANG[lang].has(tok) : ALL_STOP.has(tok);
}

/**
 * Simple stopword + diacritic language detector (vi / en / es / fr).
 * Tokens unique to a single language's stopword list get double weight.
 */
export function detectLang(text: string): DocLang {
  const sample = nfc(text).slice(0, 6000);
  const scores: Record<DocLang, number> = { vi: 0, en: 0, es: 0, fr: 0 };
  const viChars = (sample.match(VI_UNIQUE_GLOBAL_RE) ?? []).length;
  scores.vi += viChars * 0.6;

  const langs: DocLang[] = ['vi', 'en', 'es', 'fr'];
  for (const m of sample.toLowerCase().matchAll(/\p{L}+/gu)) {
    const w = m[0];
    const hits: DocLang[] = [];
    for (const l of langs) if (STOP_BY_LANG[l].has(w)) hits.push(l);
    if (hits.length === 1) scores[hits[0]] += 2;
    else for (const l of hits) scores[l] += 0.5;
  }

  let best: DocLang = 'en';
  let bestScore = 0;
  for (const l of langs) {
    if (scores[l] > bestScore) {
      bestScore = scores[l];
      best = l;
    }
  }
  return best;
}

/**
 * Light, safe suffix stemmer for English/Spanish scientific vocabulary.
 * Preserves diacritics on the stem so exact Vietnamese matching is untouched
 * (native Vietnamese words never end in s, ies, rion, non, or ium).
 */
export function stem(w: string): string {
  if (w.length < 4) return w;
  const f = fold(w);
  if (f.endsWith('rion') && w.length >= 7) return w.slice(0, -2) + 'a'; // mitochondrion -> mitochondria
  if (f.endsWith('non') && w.length >= 7) return w.slice(0, -2) + 'a'; // phenomenon -> phenomena
  if (f.endsWith('ium') && w.length >= 6) return w.slice(0, -2) + 'a'; // bacterium -> bacteria
  if (f.endsWith('ies') && w.length >= 5) return w.slice(0, -3) + 'y'; // bodies -> body, elasticities -> elasticity
  if (/(?:ss|sh|ch|x|z)es$/.test(f) && w.length >= 5) return w.slice(0, -2); // processes -> process, masses -> mass
  if (/(?:ion|tron|proton|leon|metal|orbital)es$/.test(f) && w.length >= 5) return w.slice(0, -2); // electrones -> electron, iones -> ion
  if (f.endsWith('s') && !/(?:ss|us|is)$/.test(f)) return w.slice(0, -1); // isotopos -> isotopo, cells -> cell
  return w;
}

const TOKEN_RE = /[\p{L}\p{N}]+/gu;

function stripPossessive(s: string): string {
  return s.replace(/(?<=\p{L})['’]s\b/giu, '');
}

/** Lowercased word tokens (syllables for Vietnamese) without stopwords. */
export function words(s: string, lang?: DocLang): string[] {
  const out: string[] = [];
  for (const m of stripPossessive(nfc(s)).toLowerCase().matchAll(TOKEN_RE)) {
    if (!isStop(m[0], lang)) out.push(m[0]);
  }
  return out;
}

/**
 * Retrieval terms: folded & lightly stemmed unigrams plus bigrams of adjacent
 * content tokens (Vietnamese compounds like "sắp xếp", "ngăn xếp", English/Spanish
 * phrases like "market equilibrium", "enlace covalente").
 * Bigrams are built over the full token stream so stopwords break compounds.
 */
export function terms(s: string, lang?: DocLang): string[] {
  const all = [...stripPossessive(nfc(s)).toLowerCase().matchAll(TOKEN_RE)].map((m) => m[0]);
  const out: string[] = [];
  for (let i = 0; i < all.length; i++) {
    const t = all[i];
    if (isStop(t, lang)) continue;
    const f = stem(fold(t));
    out.push(f);
    const n = all[i + 1];
    if (n && !isStop(n, lang)) out.push(f + '_' + stem(fold(n)));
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
      // keep "A." option labels, initials, and abbreviations like "e.g." / "i.e." attached
      const before = s.slice(Math.max(0, i - 2), i);
      if (/(^|\s|\()\p{L}$/u.test(before)) continue;
      if (/\b(?:e\.g|i\.e|pl|etc|vs)$/i.test(s.slice(Math.max(0, i - 5), i))) continue;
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
