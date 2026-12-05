// Offline question generation by extraction from the student's documents, and
// grading. Every question carries the exact source sentence it came from and is
// generated in the document's detected language (vi / en / es / fr).
import type { Bm25Index } from './search';
import type { ExamStyle } from './style';
import { detectLang, fold, isStop, sentences, stem, words, type DocLang } from './text';
import { rng, type Rng } from './rng';
import type { Chunk, Citation, Exam, QResult, Question } from './types';

const CX_RE = /(?:O|Omega|Theta|Θ|Ω)\((?:[^()]|\([^()]*\))*\)/g;
const META_SENT_RE = /^(?:Course:|Excerpted from|Changes:|Source:|Asignatura:|Extracto del|Cambios:|Fuente:)|wikipedia\.org|CC BY-SA/i;

const BAD_TERM_START_VI = /^(đây|đó|nó|trường hợp|nhược điểm|ưu điểm|độ phức tạp|công thức|lời giải|khi|nếu|hai thao tác|thao tác|cả hai|trong|nhờ|tuy nhiên|mọi|các)\b/i;
const BAD_TERM_START_EN = /^(this|that|these|those|it|they|he|she|we|there|here|the worst|such|some|many|most|several|other|another|both|each|every|neither|either|however|therefore|although|but|and|or|when|if|while|since|because|once|after|before|during|rather|unlike|generally|mathematically|alternatively|otherwise|hence|thus|to|for|at|by|from|with|without|starting|dividing|changing|under|over|as|all of|one of|one observer|suppose|consider|assume|note|remember|in the|in this|in other|in contrast|in practice|in general|in addition|on the|of the|for example|the latter|the former|the two|the first|the second|the third|the same|the result|the effect|the total|the phrase|the factor|the rate|the percentage|the shift|the movement|the change|the increase|the decrease|the energy|the contents|the products|the details|the raw|the concept|the modern|the principle|the process|the electrons|the general|the quantity|a situation|a rise|a fall|a person|a good with|a collision between|an increase|an additional|such organisms|biology textbooks|treatments of|speeds experienced|demand for|price elasticities|other elasticities|market goods|total gdp|dividing total)\b/i;
const BAD_TERM_START_ES = /^(esto|esta|este|estos|estas|eso|esa|esos|esas|ello|ellos|ellas|él|ella|aquí|allí|ahí|sin embargo|no obstante|por ejemplo|por tanto|por ello|por eso|aunque|cuando|si|mientras|debido|además|también|así|entonces|luego|para|por|con|sin|sobre|entre|desde|hasta|hacia|según|siguiendo|a pesar|en virtud|en contraste|en pocas|en alguna|en general|algunos|algunas|otros|otras|cada|ambos|ambas|ningún|ni|hay|más del|cuanto más|anteriormente|ocasionalmente|la mayoría|el conjunto|esta fuerza|el volumen|las masas|los tamaños|los átomos|los grupos|la explicación|el término|una diferencia|es la|son)\b/i;

const BAD_DEF_START_EN = /^(not|also|often|usually|always|never|still|likely|used|made|found|said|given|shown|divided|converted|formed|produced|organized|based|calculated|represented|transported|absorbed|released|conserved|adjusted|greater|less|smaller|higher|lower|more|very|strictly|similar|equal|proportional|able|willing|about|around|up to|best|credited|sometimes|commonly|generally|typically|mainly|simply|only|already|now|then|here|there|a good example|an example|by far|up to)\b/i;
const BAD_DEF_START_ES = /^(no|también|muy|más|menos|similar|aproximadamente|estrictamente|suficientemente|ligeramente|frecuente|necesario|posible|probable|capaz|igual|mayor|menor|diferente|distinto|alrededor|cerca|lejos|microscópicos|intermediado|descrita|llamados)\b/i;

const DOMAIN_PREFIX_RE = /^(?:In (?:microeconomics|macroeconomics|physics|biology|chemistry|Newtonian mechanics|classical mechanics|eukaryotes|plants|animals)|En química),\s+/i;
const PROPER_START_RE = /^(?:[A-Z]{2,}|Newton|Calvin|Bohr|Rutherford|Krebs|Planck|Einstein|Marshall|Hooke|Ohm|Faraday|Avogadro|Mendel|Darwin|Euclid|Pythagoras)/;

export interface Fact {
  kind: 'definition' | 'complexity' | 'cloze';
  lang?: DocLang;
  term?: string;
  rawTerm?: string;
  verb?: string;
  reverse?: boolean;
  definition?: string;
  sentence: string;
  chunk: Chunk;
  start: number;
  end: number;
  cx?: string[];
  blank?: string;
}

export function isVietnamese(text: string): boolean {
  return detectLang(text) === 'vi';
}

function capFirst(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

function lcFirst(s: string): string {
  return s ? s[0].toLowerCase() + s.slice(1) : s;
}

function safeLcFirst(s: string): string {
  if (!s || PROPER_START_RE.test(s)) return s;
  return s[0].toLowerCase() + s.slice(1);
}

function stripLeadingArticle(term: string, lang: DocLang): string {
  if (lang === 'en') return term.replace(/^(?:the|an?)\s+/i, '').trim();
  if (lang === 'es') return term.replace(/^(?:el|la|los|las|un|una|unos|unas)\s+/i, '').trim();
  if (lang === 'fr') return term.replace(/^(?:le|la|les|l'|un|une|des)\s+/i, '').trim();
  return term;
}

function citeOf(f: { chunk: Chunk; start: number; end: number; sentence: string }, n = 1): Citation {
  const c = f.chunk;
  return { n, chunkId: c.id, docId: c.docId, docName: c.docName, page: c.page, topic: c.topic, snippet: f.sentence, start: f.start, end: f.end };
}

function docLangMap(chunks: Chunk[]): Map<string, DocLang> {
  const byDoc = new Map<string, string[]>();
  for (const c of chunks) {
    const arr = byDoc.get(c.docId) ?? [];
    if (arr.length < 24) arr.push(c.text);
    byDoc.set(c.docId, arr);
  }
  const out = new Map<string, DocLang>();
  for (const [id, texts] of byDoc) out.set(id, detectLang(texts.join(' ')));
  return out;
}

export function extractFacts(chunks: Chunk[]): Fact[] {
  const langs = docLangMap(chunks);
  const facts: Fact[] = [];

  for (const c of chunks) {
    const lang = langs.get(c.docId) ?? 'en';
    for (const s of sentences(c.text)) {
      // skip attribution lines and fragments cut by a page break
      if (META_SENT_RE.test(s.text)) continue;
      if (!/^[\p{Lu}\d]/u.test(s.text) || !/[.!?]$/.test(s.text)) continue;
      const base = { sentence: s.text, chunk: c, start: c.start + s.start, end: c.start + s.end, lang };

      if (lang === 'vi') {
        const d = /^(.{3,70}?)\s+(là)\s+(.{12,})$/u.exec(s.text);
        if (d && !BAD_TERM_START_VI.test(d[1]) && d[1].split(/\s+/).length <= 9 && !/[,:;]/.test(d[1]) && d[3].split(/\s+/).length >= 6) {
          facts.push({ ...base, kind: 'definition', term: d[1].trim(), rawTerm: d[1].trim(), verb: 'là', definition: d[3].replace(/[.!?]$/, '') });
        }
      } else if (lang === 'en') {
        // Reverse definition: "... is called / is known as TERM"
        const rev = /^(.{18,160}?)\s+(is|are)\s+(?:also\s+)?(?:called|known as|referred to as)\s+((?:the\s+|an?\s+)?[A-Za-z][A-Za-z0-9\s-]{2,42}?)(?:\s*\([^)]*\))?(?:\s*,|\s+which\b|\s+that\b|\s+where\b|\s+or\b|[.!?])/u.exec(
          s.text,
        );
        if (rev && !BAD_TERM_START_EN.test(rev[1]) && rev[3].split(/\s+/).length <= 5) {
          const raw = rev[3].trim();
          const clean = capFirst(stripLeadingArticle(raw, 'en'));
          if (clean.length >= 3 && !isStop(clean.toLowerCase(), 'en')) {
            facts.push({
              ...base,
              kind: 'definition',
              term: clean,
              rawTerm: raw,
              verb: rev[2].toLowerCase(),
              reverse: true,
              definition: lcFirst(rev[1].trim()),
            });
          }
        } else {
          // Forward definition: "[In physics, ] TERM (is|are|refers to|is defined as) DEFINITION"
          const body = s.text.replace(DOMAIN_PREFIX_RE, '');
          // Collapse long parenthetical explanations inside the subject, e.g. "momentum (pl.: ...)"
          const d = /^(.{3,68}?)(?:\s*\([^)]{20,}\))?\s+(is|are|usually refers to|refers to|is defined as)\s+(.{18,})$/u.exec(body);
          if (d) {
            const rawSubj = d[1].trim();
            const verb = d[2].toLowerCase();
            const def = d[3].replace(/[.!?]$/, '').trim();
            if (
              !BAD_TERM_START_EN.test(rawSubj) &&
              !BAD_DEF_START_EN.test(def) &&
              !/\b(?:when|where|which|that|who)\b/i.test(rawSubj) &&
              rawSubj.split(/\s+/).length <= 8 &&
              !/[,:;]/.test(rawSubj) &&
              def.split(/\s+/).length >= 6
            ) {
              const clean = capFirst(rawSubj.replace(/^the term\s+/i, ''));
              facts.push({ ...base, kind: 'definition', term: clean, rawTerm: rawSubj, verb, definition: def });
            }
          }
        }
      } else if (lang === 'es') {
        // Reverse definition: "... se denomina(n) / se llama(n) / son llamados / se conoce como TERM"
        const rev = /^(.{18,170}?)(?:,\s*(?:que|y por ello)\s+|\s+)(?:se denominan?|se llaman?|son llamados|se (?:las |les )?conoce como|recibe el nombre de)\s+((?:el\s+|la\s+|los\s+|las\s+|un\s+|una\s+)?[A-Za-zÁÉÍÓÚÜÑáéíóúüñ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s-]{2,42}?)(?:[.,;:]|\s+y\s+se\b|\s+por\s+formar\b|\s+en\s+virtud\b)/u.exec(
          s.text,
        );
        if (rev && rev[2].split(/\s+/).length <= 5) {
          const raw = rev[2].trim();
          const clean = capFirst(stripLeadingArticle(raw, 'es'));
          if (clean.length >= 4 && !isStop(clean.toLowerCase(), 'es')) {
            facts.push({
              ...base,
              kind: 'definition',
              term: clean,
              rawTerm: raw,
              verb: 'se denomina',
              reverse: true,
              definition: lcFirst(rev[1].trim()),
            });
          }
        } else {
          const body = s.text.replace(DOMAIN_PREFIX_RE, '');
          const d = /^(.{3,68}?)\s+(es|son)\s+(.{18,})$/u.exec(body);
          if (d) {
            const rawSubj = d[1].trim();
            const verb = d[2].toLowerCase();
            const def = d[3].replace(/[.!?]$/, '').trim();
            if (
              !BAD_TERM_START_ES.test(rawSubj) &&
              !BAD_DEF_START_ES.test(def) &&
              rawSubj.split(/\s+/).length <= 8 &&
              !/[,:;]/.test(rawSubj) &&
              def.split(/\s+/).length >= 6
            ) {
              facts.push({ ...base, kind: 'definition', term: capFirst(rawSubj), rawTerm: rawSubj, verb, definition: def });
            }
          }
        }
      } else if (lang === 'fr') {
        const d = /^(.{3,68}?)\s+(est|sont|désigne)\s+(.{18,})$/u.exec(s.text);
        if (d && d[1].split(/\s+/).length <= 8 && !/[,:;]/.test(d[1]) && d[3].split(/\s+/).length >= 6) {
          facts.push({ ...base, kind: 'definition', term: capFirst(d[1].trim()), rawTerm: d[1].trim(), verb: d[2].toLowerCase(), definition: d[3].replace(/[.!?]$/, '').trim() });
        }
      }

      const cx = s.text.match(CX_RE);
      if (cx && cx.length) facts.push({ ...base, kind: 'complexity', cx: [...new Set(cx)] });
    }
  }
  return facts;
}

function stripNumber(h: string) {
  return h.replace(/^\s*(chương|bài giảng|chapter|lecture|lección|leccion|capítulo|capitulo|tema|leçon|chapitre)?\s*[\dIVX]+(\.\d+)*\.?\s*/i, '').trim();
}

interface Pool {
  terms: string[];
  cx: string[];
  clozeTerms: string[];
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Build cloze facts for courses that don't have Big-O complexity expressions
 * (e.g. Biology, Physics, Economics, Chemistry): pick clean sentences containing
 * one of the course's domain terms (from definitions, section titles, and
 * high-IDF phrases) and blank that exact term.
 */
function buildClozeFacts(chunks: Chunk[], index: Bm25Index, defFacts: Fact[], lang: DocLang): { clozeFacts: Fact[]; clozeTerms: string[] } {
  // Gather clean domain-concept vocabulary ONLY from definitions, section headings,
  // acronyms, and multi-word PMI compounds (never random single adverbs/verbs/names).
  const vocab = new Map<string, string>();
  const addVocab = (raw: string, allowSingle = true) => {
    const clean = stripLeadingArticle(raw.replace(/\s*\([^)]*\)/g, '').trim(), lang);
    const parts = clean.split(/\s+/);
    const wc = parts.length;
    if (clean.length < 4 || clean.length > 34 || wc > 4) return;
    if (!allowSingle && wc < 2 && !/^[A-Z]{2,6}$/.test(clean)) return;
    if (/\d/.test(clean) || /[,:;?!]/.test(clean)) return;
    if (/^(?:what|how|why|qué|que|cómo|como|overview|history|forms|shifts|everyday|metales,)\b/i.test(clean)) return;
    if (/(?:ly|mente|ing|ed)$/i.test(clean) && wc === 1) return;
    if (isStop(clean.toLowerCase(), lang) || isStop(parts[0].toLowerCase(), lang)) return;
    const key = stem(fold(clean.toLowerCase()));
    if (!vocab.has(key)) vocab.set(key, /^[A-Z]{2,6}$/.test(clean) ? clean : clean.toLowerCase());
  };

  for (const f of defFacts) if (f.term) addVocab(f.term, true);
  for (const tp of new Set(chunks.map((c) => c.topic))) {
    const stripped = stripNumber(tp);
    for (const part of stripped.split(/[:–—]/)) addVocab(part.trim(), true);
  }
  for (const c of chunks) {
    if (META_SENT_RE.test(c.text)) continue;
    for (const k of index.keywords(c.text, 4, lang)) {
      if (!/wikipedia|licencia|cc|by-sa|oldid/i.test(k)) addVocab(k, false);
    }
  }

  const termsList = [...vocab.values()].sort((a, b) => b.length - a.length);
  const clozeFacts: Fact[] = [];
  const usedBlankPerSent = new Set<string>();

  for (const c of chunks) {
    for (const s of sentences(c.text)) {
      if (META_SENT_RE.test(s.text)) continue;
      if (!/^[\p{Lu}\d]/u.test(s.text) || !/[.!?]$/.test(s.text)) continue;
      const wc = s.text.split(/\s+/).length;
      if (wc < 10 || wc > 42) continue;
      if (usedBlankPerSent.has(s.text)) continue;

      for (const cand of termsList) {
        const re = new RegExp(`(?<!\\p{L})(${escapeRe(cand)})(?!\\p{L})`, 'iu');
        const m = re.exec(s.text);
        if (!m || m.index === undefined) continue;
        // prefer blanks that aren't the very first word (cleaner grammar & case match)
        if (m.index < 6) continue;
        const exact = m[1];
        usedBlankPerSent.add(s.text);
        clozeFacts.push({
          kind: 'cloze',
          lang,
          blank: exact,
          term: exact,
          sentence: s.text,
          chunk: c,
          start: c.start + s.start,
          end: c.start + s.end,
        });
        break;
      }
    }
  }
  return { clozeFacts, clozeTerms: [...vocab.values()] };
}

function makeMcqDefinition(f: Fact, pool: Pool, r: Rng, lang: DocLang, id: string, points: number): Question | null {
  const fNorm = stem(fold(stripLeadingArticle(f.term!, lang).toLowerCase()));
  const candidates = pool.terms.filter((t) => {
    const tNorm = stem(fold(stripLeadingArticle(t, lang).toLowerCase()));
    return tNorm !== fNorm && !tNorm.includes(fNorm) && !fNorm.includes(tNorm);
  });
  const others: string[] = [];
  for (const cand of r.shuffle(candidates)) {
    const cn = stem(fold(stripLeadingArticle(cand, lang).toLowerCase()));
    if (others.some((o) => {
      const on = stem(fold(stripLeadingArticle(o, lang).toLowerCase()));
      return on.includes(cn) || cn.includes(on);
    })) continue;
    others.push(cand);
    if (others.length === 3) break;
  }
  if (others.length < 3) return null;
  const opts = r.shuffle([f.term!, ...others]);
  const prompt =
    lang === 'vi'
      ? `Khái niệm nào được mô tả như sau: “${f.definition}”?`
      : lang === 'es'
        ? `¿Qué concepto se describe como: «${f.definition}»?`
        : lang === 'fr'
          ? `Quel concept est décrit comme : « ${f.definition} » ?`
          : `Which term is described as: “${f.definition}”?`;
  return {
    id,
    type: 'mcq',
    topic: f.chunk.topic,
    points,
    prompt,
    options: opts,
    answerIndex: opts.indexOf(f.term!),
    source: citeOf(f),
  };
}

function blankFirst(sentence: string, target: string): string {
  const i = sentence.indexOf(target);
  return i >= 0 ? sentence.slice(0, i) + '_____' + sentence.slice(i + target.length) : sentence;
}

function clozePrefix(lang: DocLang): string {
  if (lang === 'vi') return 'Điền vào chỗ trống: ';
  if (lang === 'es') return 'Complete el espacio: ';
  if (lang === 'fr') return 'Complétez le blanc : ';
  return 'Fill in the blank: ';
}

function makeMcqCx(f: Fact, pool: Pool, r: Rng, lang: DocLang, id: string, points: number): Question | null {
  const target = r.pick(f.cx!);
  const others = r.shuffle(pool.cx.filter((x) => !f.cx!.includes(x))).slice(0, 3);
  if (others.length < 3) return null;
  const opts = r.shuffle([target, ...others]);
  return {
    id,
    type: 'mcq',
    topic: f.chunk.topic,
    points,
    prompt: clozePrefix(lang) + blankFirst(f.sentence, target),
    options: opts,
    answerIndex: opts.indexOf(target),
    source: citeOf(f),
  };
}

function makeMcqCloze(f: Fact, pool: Pool, r: Rng, lang: DocLang, id: string, points: number): Question | null {
  const target = f.blank!;
  const targetKey = stem(fold(target.toLowerCase()));
  const startsUpper = /^\p{Lu}/u.test(target) && !/^[A-Z]{2,}/.test(target);
  const sentFold = fold(f.sentence.toLowerCase());
  const cands = pool.clozeTerms.filter((t) => {
    const tk = stem(fold(t.toLowerCase()));
    return tk !== targetKey && !sentFold.includes(fold(t.toLowerCase()));
  });
  const others = r
    .shuffle(cands)
    .slice(0, 3)
    .map((x) => (startsUpper ? capFirst(x) : x));
  if (others.length < 3) return null;
  const opts = r.shuffle([target, ...others]);
  return {
    id,
    type: 'mcq',
    topic: f.chunk.topic,
    points,
    prompt: clozePrefix(lang) + blankFirst(f.sentence, target),
    options: opts,
    answerIndex: opts.indexOf(target),
    source: citeOf(f),
  };
}

function tfPrefix(lang: DocLang): string {
  if (lang === 'vi') return 'Đúng hay sai: ';
  if (lang === 'es') return 'Verdadero o falso: ';
  if (lang === 'fr') return 'Vrai ou faux : ';
  return 'True or false: ';
}

function makeTf(f: Fact, pool: Pool, r: Rng, lang: DocLang, id: string, points: number): Question | null {
  const truth = r.next() < 0.5;
  let stmt = f.sentence;
  if (!truth) {
    if (f.kind === 'complexity') {
      const target = r.pick(f.cx!);
      const alt = r.shuffle(pool.cx.filter((x) => !f.cx!.includes(x)))[0];
      if (!alt) return null;
      stmt = f.sentence.replace(target, alt);
    } else if (f.kind === 'cloze') {
      const target = f.blank!;
      const targetKey = stem(fold(target.toLowerCase()));
      const alt = r.shuffle(pool.clozeTerms.filter((t) => stem(fold(t.toLowerCase())) !== targetKey && !fold(f.sentence.toLowerCase()).includes(fold(t.toLowerCase()))))[0];
      if (!alt) return null;
      const replacement = /^\p{Lu}/u.test(target) && !/^[A-Z]{2,}/.test(target) ? capFirst(alt) : alt;
      stmt = f.sentence.replace(target, replacement);
    } else {
      const targetKey = stem(fold(f.term!.toLowerCase()));
      const alt = r.shuffle(pool.terms.filter((t) => stem(fold(t.toLowerCase())) !== targetKey))[0];
      if (!alt) return null;
      if (f.reverse && f.rawTerm) {
        stmt = f.sentence.replace(f.rawTerm, lcFirst(alt));
      } else {
        const copula =
          lang === 'vi'
            ? 'là'
            : lang === 'es'
              ? /^(?:los|las)\b|s$/i.test(alt) ? 'son' : 'es'
              : lang === 'fr'
                ? /^(?:les)\b/i.test(alt) ? 'sont' : 'est'
                : f.verb === 'refers to' || f.verb === 'usually refers to'
                  ? 'refers to'
                  : /s$|ia$/i.test(alt) && !/(?:sis|us|ss|ics)$/i.test(alt)
                    ? 'are'
                    : 'is';
        stmt = `${capFirst(alt)} ${copula} ${f.definition}.`;
      }
    }
  }
  return {
    id,
    type: 'tf',
    topic: f.chunk.topic,
    points,
    prompt: tfPrefix(lang) + stmt,
    answerBool: truth,
    source: citeOf(f),
  };
}

function makeEssayPrompt(name: string, style: ExamStyle, lang: DocLang, r: Rng): string {
  const cleanName = name.replace(/[.?!]+$/, '').trim();
  if (lang === 'vi') {
    const verb =
      / và /.test(cleanName) && style.verbs.some((v) => /so sánh/i.test(v))
        ? style.verbs.find((v) => /so sánh/i.test(v))!
        : style.verbs.find((v) => !/so sánh/i.test(v)) ?? style.verbs[0];
    if (/^(so sánh|trình bày|nêu)/i.test(cleanName)) return `${capFirst(cleanName)}.`;
    return /so sánh/i.test(verb)
      ? `${verb} ${lcFirst(cleanName)}.`
      : `${verb} ${r.pick(['khái niệm, đặc điểm và độ phức tạp liên quan đến', 'những ý chính về', 'ý tưởng và tính chất của'])} ${lcFirst(cleanName)}.`;
  }
  if (lang === 'es') {
    if (/^(?:qué|que|cómo|como|por qué|cuál)\b/i.test(cleanName)) return `¿${capFirst(cleanName)}?`;
    if (/ y /.test(cleanName)) return `Compare ${safeLcFirst(cleanName)}.`;
    const esVerb = style.verbs.find((v) => /^(?:Explique|Describa|Analice|Defina|Indique|Exponga)$/i.test(v)) ?? 'Explique';
    const hasArt = /^(?:el|la|los|las|un|una)\b/i.test(cleanName);
    return hasArt
      ? `${capFirst(esVerb)} ${safeLcFirst(cleanName)}.`
      : `${capFirst(esVerb)} ${r.pick(['el concepto de', 'los aspectos clave sobre', 'las características principales sobre'])} ${safeLcFirst(cleanName)}.`;
  }
  if (lang === 'fr') {
    if (/^(?:qu'est|que|comment|pourquoi)\b/i.test(cleanName)) return `${capFirst(cleanName)} ?`;
    if (/ et /.test(cleanName)) return `Comparez ${safeLcFirst(cleanName)}.`;
    return `Expliquez ${safeLcFirst(cleanName)}.`;
  }
  // English
  if (/^(?:what (?:is|are|makes|does|do)|how |why )/i.test(cleanName)) return `${capFirst(cleanName)}?`;
  if (/^what\b/i.test(cleanName)) return `Explain ${safeLcFirst(cleanName)}.`;
  if (/^(?:compare|explain|describe|state|discuss|outline)\b/i.test(cleanName)) return `${capFirst(cleanName)}.`;
  if (/ and /.test(cleanName)) return `Compare ${safeLcFirst(cleanName)}.`;
  const allowState = /\b(?:law|laws|principle|theorem)\b/i.test(cleanName);
  const enVerb =
    style.verbs.find((v) => /^(?:Explain|Describe|Discuss|Outline)$/i.test(v) || (allowState && /^State$/i.test(v))) ??
    (allowState ? 'State' : 'Explain');
  return `${capFirst(enVerb)} ${safeLcFirst(cleanName)}.`;
}

function makeEssay(
  index: Bm25Index,
  topic: string,
  chunks: Chunk[],
  style: ExamStyle,
  lang: DocLang,
  id: string,
  points: number,
  r: Rng,
): Question | null {
  if (!chunks.length) return null;
  const name = stripNumber(topic);
  const allSents = chunks.flatMap((c) => sentences(c.text).map((s) => ({ c, s })));
  const cleanSents = allSents.filter(
    (x) => !META_SENT_RE.test(x.s.text) && /^[\p{Lu}\d]/u.test(x.s.text) && /[.!?]$/.test(x.s.text),
  );
  const poolSents = cleanSents.length ? cleanSents : allSents.filter((x) => !META_SENT_RE.test(x.s.text));
  if (!poolSents.length) return null;

  // reference answer: the most keyword-dense sentences of the section
  const scored = poolSents
    .map((x) => ({ ...x, w: index.keywords(x.s.text, 4, lang).length + (x.s.text.match(CX_RE)?.length ?? 0) }))
    .sort((a, b) => b.w - a.w)
    .slice(0, 3);
  const reference = scored.map((x) => x.s.text).join(' ');
  const kws: string[] = [];
  for (const k of [...(reference.match(CX_RE) ?? []), ...index.keywords(reference, 8, lang)]) {
    const f = stem(fold(k.toLowerCase()));
    if (!kws.some((x) => {
      const fx = stem(fold(x.toLowerCase()));
      return fx.includes(f) || f.includes(fx);
    })) {
      kws.push(k);
    }
  }
  kws.splice(6);
  const lead = scored[0];
  const prompt = makeEssayPrompt(name, style, lang, r);
  return {
    id,
    type: 'essay',
    topic,
    points,
    prompt,
    reference,
    keywords: kws,
    source: citeOf({ chunk: lead.c, start: lead.c.start + lead.s.start, end: lead.c.start + lead.s.end, sentence: lead.s.text }),
  };
}

export interface GenOptions {
  seed?: number;
  scale?: number; // 1 = same size as the course's past exam, 2 = double
  topicWeight?: (topic: string) => number; // >1 to favour weak topics
  title?: string;
}

export function pointsUnit(val: number, lang: DocLang): string {
  if (lang === 'vi') return 'điểm';
  if (lang === 'es') return val === 1 ? 'punto' : 'puntos';
  if (lang === 'fr') return val === 1 ? 'point' : 'points';
  return val === 1 ? 'point' : 'points';
}

function defaultExamTitle(lang: DocLang): string {
  if (lang === 'vi') return 'Đề luyện tập';
  if (lang === 'es') return 'Examen de práctica';
  if (lang === 'fr') return 'Examen blanc';
  return 'Practice exam';
}

export function generateExam(index: Bm25Index, style: ExamStyle, opts: GenOptions = {}): Exam {
  const seed = opts.seed ?? Date.now();
  const r = rng(seed);
  const chunks = index.chunks;
  const lang = detectLang(chunks.map((c) => c.text).join(' '));
  const baseFacts = extractFacts(chunks);
  const defFacts = baseFacts.filter((f) => f.kind === 'definition');
  const cxFacts = baseFacts.filter((f) => f.kind === 'complexity');

  const { clozeFacts, clozeTerms } = cxFacts.length >= 4 ? { clozeFacts: [] as Fact[], clozeTerms: [] as string[] } : buildClozeFacts(chunks, index, defFacts, lang);
  const facts: Fact[] = [...baseFacts, ...clozeFacts];

  const pool: Pool = {
    terms: [...new Map(defFacts.map((f) => [stem(fold(f.term!).toLowerCase()), f.term!])).values()],
    cx: [...new Set(cxFacts.flatMap((f) => f.cx ?? []))],
    clozeTerms,
  };

  const w = opts.topicWeight ?? (() => 1);
  const weightedPick = <T extends { chunk?: Chunk; topic?: string }>(xs: T[], topicOf: (x: T) => string): T | undefined => {
    if (!xs.length) return undefined;
    const ws = xs.map((x) => Math.max(0.05, w(topicOf(x))));
    let t = r.next() * ws.reduce((a, b) => a + b, 0);
    for (let i = 0; i < xs.length; i++) if ((t -= ws[i]) <= 0) return xs[i];
    return xs[xs.length - 1];
  };
  const scale = opts.scale ?? 1;
  const nMcq = Math.max(1, Math.round(style.mcq * scale));
  const nTf = Math.round(style.tf * scale);
  const nEssay = Math.max(1, Math.round(style.essay * scale));
  const used = new Set<string>();
  const usedTopicsObjective = new Map<string, number>();

  const take = (make: (f: Fact, id: string) => Question | null, kinds: Fact['kind'][], id: string): Question | null => {
    for (let tries = 0; tries < 50; tries++) {
      const avail = facts.filter((f) => kinds.includes(f.kind) && !used.has(f.sentence));
      const f = weightedPick(avail, (x) => x.chunk.topic);
      if (!f) return null;
      const penalty = usedTopicsObjective.get(f.chunk.topic) ?? 0;
      if (penalty && r.next() < 0.6) continue;
      const q = make(f, id);
      used.add(f.sentence);
      if (q) {
        usedTopicsObjective.set(f.chunk.topic, penalty + 1);
        return q;
      }
    }
    return null;
  };

  const makeObj = (f: Fact, id: string) => {
    const fLang = f.lang ?? lang;
    if (f.kind === 'definition') return makeMcqDefinition(f, pool, r, fLang, id, style.mcqPoints);
    if (f.kind === 'complexity') return makeMcqCx(f, pool, r, fLang, id, style.mcqPoints);
    return makeMcqCloze(f, pool, r, fLang, id, style.mcqPoints);
  };

  const altKind: Fact['kind'] = pool.cx.length >= 4 ? 'complexity' : 'cloze';
  const objective: Question[] = [];
  for (let i = 0; i < nMcq; i++) {
    const useDef = r.next() < 0.5;
    const primaryKind: Fact['kind'] = useDef ? 'definition' : altKind;
    const q =
      take(makeObj, [primaryKind], `q${objective.length + 1}`) ??
      take(makeObj, ['definition', 'complexity', 'cloze'], `q${objective.length + 1}`);
    if (q) objective.push(q);
  }
  for (let i = 0; i < nTf; i++) {
    const q = take(
      (f, id) => makeTf(f, pool, r, f.lang ?? lang, id, style.tfPoints),
      ['definition', 'complexity', 'cloze'],
      `q${objective.length + 1}`,
    );
    if (q) objective.push(q);
  }

  const byTopic = new Map<string, Chunk[]>();
  for (const c of chunks) byTopic.set(c.topic, [...(byTopic.get(c.topic) ?? []), c]);
  const topics = [...byTopic.keys()]
    .filter((t) => byTopic.get(t)![0].docTitle !== t)
    .filter((t) => (byTopic.get(t)?.length ?? 0) >= 2 || byTopic.get(t)![0].text.length > 200);
  const essays: Question[] = [];
  const usedT = new Set<string>();
  for (let i = 0; i < nEssay; i++) {
    const t = weightedPick(
      topics.filter((x) => !usedT.has(x)).map((x) => ({ topic: x })),
      (x) => x.topic!,
    );
    if (!t) break;
    usedT.add(t.topic!);
    const q = makeEssay(index, t.topic!, byTopic.get(t.topic!)!, style, lang, `q${objective.length + essays.length + 1}`, style.essayPoints, r);
    if (q) essays.push(q);
  }

  const sum = (qs: Question[]) => qs.reduce((a, q) => a + q.points, 0);
  const fmt = (x: number) => (lang === 'vi' || lang === 'es' ? x.toString().replace('.', ',') : x.toString());
  const objSum = sum(objective);
  const essSum = sum(essays);
  return {
    id: `exam-${seed}`,
    title: opts.title ?? defaultExamTitle(lang),
    createdAt: Date.now(),
    durationMin: Math.round(style.durationMin * scale),
    styleNote: style.source ?? '',
    lang,
    numbering: style.numbering,
    sections: [
      { title: `${style.objectiveTitle} (${fmt(objSum)} ${pointsUnit(objSum, lang)})`, questions: objective },
      { title: `${style.essayTitle} (${fmt(essSum)} ${pointsUnit(essSum, lang)})`, questions: essays },
    ].filter((s) => s.questions.length),
  };
}

export type Response = number | boolean | string | undefined;

export function gradeQuestion(q: Question, resp: Response): QResult {
  const base = { qid: q.id, topic: q.topic, points: q.points };
  if (q.type === 'mcq') {
    const ok = resp === q.answerIndex;
    return { ...base, score: ok ? 1 : 0, earned: ok ? q.points : 0, feedback: ok ? 'correct' : 'incorrect' };
  }
  if (q.type === 'tf') {
    const ok = resp === q.answerBool;
    return { ...base, score: ok ? 1 : 0, earned: ok ? q.points : 0, feedback: ok ? 'correct' : 'incorrect' };
  }
  const text = typeof resp === 'string' ? resp : '';
  const ans = fold(text.toLowerCase()).replace(/\s+/g, ' ');
  const ansWords = new Set(words(text).map((w) => stem(fold(w))));
  const ansStemmed = ans
    .split(/\s+/)
    .map((w) => stem(w.replace(/[^\p{L}\p{N}]/gu, '')))
    .join(' ');
  const kws = q.keywords ?? [];
  const missing: string[] = [];
  let hit = 0;
  for (const k of kws) {
    const fk = fold(k.toLowerCase()).replace(/\s+/g, ' ');
    const fks = fk.includes(' ')
      ? fk
          .split(' ')
          .map((w) => stem(w))
          .join(' ')
      : stem(fk);
    const ok = fk.includes('(')
      ? ans.replace(/\s/g, '').includes(fk.replace(/\s/g, ''))
      : fk.includes(' ')
        ? ans.includes(fk) || ansStemmed.includes(fks)
        : ansWords.has(fks) || ansWords.has(fk);
    if (ok) hit++;
    else missing.push(k);
  }
  const score = kws.length ? hit / kws.length : 0;
  const earned = Math.round(score * q.points * 4) / 4;
  return { ...base, score, earned, feedback: 'keywords', missing };
}
