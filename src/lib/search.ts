// Chunking + BM25 retrieval over the student's own documents only.
import { detectLang, fold, hasVietnameseDiacritics, isStop, nfc, sentences, stem, terms, words, type DocLang } from './text';
import type { Chunk, DocRec } from './types';

const FILLER = new Set([
  // Vietnamese
  'chẳng hạn', 'ví dụ', 'có thể', 'sau đó', 'nghĩa là', 'thường dùng', 'trường hợp', 'phần tử', 'thao tác', 'cấu trúc', 'dữ liệu', 'thuật toán', 'độ phức', 'phức tạp',
  // English
  'for example', 'such as', 'in addition', 'other words', 'same time', 'first time', 'each other', 'different types', 'many different', 'one another', 'known as', 'called the', 'used to', 'due to', 'part of', 'form of', 'kind of', 'type of', 'number of', 'amount of',
  // Spanish
  'por ejemplo', 'sin embargo', 'es decir', 'mismo tiempo', 'cada uno', 'otra manera', 'pocas palabras', 'partir de', 'acuerdo con', 'respecto de', 'se denomina', 'se llaman', 'se llama', 'se conoce', 'puede ser', 'pueden ser',
]);

const SKIP_ACRONYM = new Set(['II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX', 'XI', 'XII', 'CC', 'BY', 'SA', 'PDF', 'URL']);
const SKIP_WORD = new Set([
  // English generic words / verbs / adjectives
  'also', 'many', 'most', 'some', 'such', 'more', 'less', 'well', 'much', 'very', 'often', 'usually', 'used', 'called', 'known', 'made', 'given', 'shown', 'same', 'other', 'another', 'others', 'first', 'second', 'third', 'example', 'examples', 'likely', 'needed', 'necessary', 'different', 'various', 'several', 'certain', 'common', 'simple', 'basic', 'main', 'major', 'important', 'general', 'specific', 'particular', 'similar', 'typical', 'possible', 'available', 'present', 'occur', 'occurs', 'called', 'forms', 'form', 'type', 'types', 'part', 'parts', 'change', 'changes', 'cause', 'causes', 'make', 'makes', 'take', 'takes', 'give', 'gives', 'mean', 'means', 'assume', 'consider', 'suppose', 'compare', 'compared', 'remain', 'remains', 'allow', 'allows', 'include', 'includes', 'including', 'involving', 'called', 'described', 'defined', 'known', 'refer', 'refers', 'found', 'seen', 'using', 'based', 'since', 'however', 'therefore', 'although', 'because', 'rather', 'instead', 'within', 'without', 'through', 'between', 'around', 'along', 'across', 'toward', 'towards', 'either', 'neither', 'whether', 'while', 'where', 'when', 'thus', 'hence', 'still', 'even', 'only', 'just', 'almost', 'about', 'above', 'below',
  // Spanish generic words / verbs / adjectives
  'como', 'puede', 'pueden', 'entre', 'sobre', 'parte', 'forma', 'tipo', 'tipos', 'mismo', 'misma', 'ejemplo', 'embargo', 'donde', 'cuando', 'menos', 'mayor', 'menor', 'realidad', 'denominadas', 'denominados', 'denominan', 'denomina', 'virtud', 'valor', 'preciso', 'distinto', 'distintos', 'diferentes', 'varios', 'varias', 'muchos', 'muchas', 'algunos', 'algunas', 'otros', 'otras', 'mediante', 'traves', 'través', 'acuerdo', 'respecto', 'manera', 'existir', 'existe', 'existen', 'cuatro', 'siete', 'diez', 'tres', 'debajo', 'encima', 'alrededor', 'hacia', 'desde', 'hasta', 'según', 'segun', 'durante', 'mientras', 'aunque', 'porque', 'además', 'ademas', 'también', 'tambien', 'incluso', 'siempre', 'nunca', 'casi', 'solo', 'sólo', 'sino', 'luego', 'entonces', 'antes', 'después', 'despues',
]);

const MAX_WORDS = 70;

/** Assign each paragraph the most recent section heading (carried across pages). */
export function chunkDoc(doc: DocRec): Chunk[] {
  const out: Chunk[] = [];
  let topic = doc.title;
  let sawSection = false;
  for (const pg of doc.pages) {
    let offset = 0;
    const paras = pg.text.split('\n');
    for (const para of paras) {
      const pStart = pg.text.indexOf(para, offset);
      offset = pStart + para.length;
      if (pg.headings.includes(para)) {
        if (para !== doc.title || sawSection) {
          topic = para;
          sawSection = true;
        }
        continue;
      }
      // group sentences of a paragraph into chunks of <= MAX_WORDS words
      const sents = sentences(para);
      let i = 0;
      while (i < sents.length) {
        let j = i;
        let wc = 0;
        while (j < sents.length && (j === i || wc + sents[j].text.split(/\s+/).length <= MAX_WORDS)) {
          wc += sents[j].text.split(/\s+/).length;
          j++;
        }
        const start = pStart + sents[i].start;
        const end = pStart + sents[j - 1].end;
        out.push({
          id: `${doc.id}:${pg.page}:${start}`,
          docId: doc.id,
          docName: doc.name,
          docTitle: doc.title,
          page: pg.page,
          topic,
          text: pg.text.slice(start, end),
          start,
          end,
        });
        i = j;
      }
    }
  }
  return out;
}

export interface Hit {
  chunk: Chunk;
  score: number;
}

export class Bm25Index {
  readonly chunks: Chunk[];
  private tf: Map<string, number>[] = [];
  private topicTerms: Set<string>[] = [];
  private len: number[] = [];
  private df = new Map<string, number>();
  private dfExact = new Map<string, number>();
  private dfFold = new Map<string, number>();
  private avgLen = 1;
  private k1 = 1.4;
  private b = 0.72;

  constructor(chunks: Chunk[]) {
    this.chunks = chunks;
    for (const c of chunks) {
      // the section topic is indexed too, so "ngăn xếp" or "mitochondria" finds its section
      const isTitle = c.topic === c.docTitle;
      const full = c.text + (isTitle ? '' : ' ' + c.topic);
      const ts = terms(full);
      const ws = words(full);
      for (const w of new Set(ws.map(stem))) this.dfExact.set(w, (this.dfExact.get(w) ?? 0) + 1);
      for (const w of new Set(ws.map((x) => stem(fold(x))))) this.dfFold.set(w, (this.dfFold.get(w) ?? 0) + 1);
      this.topicTerms.push(new Set(isTitle ? [] : terms(c.topic)));
      const m = new Map<string, number>();
      for (const t of ts) m.set(t, (m.get(t) ?? 0) + 1);
      this.tf.push(m);
      this.len.push(ts.length);
      for (const t of m.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
    }
    this.avgLen = this.len.reduce((a, b) => a + b, 0) / Math.max(1, this.len.length);
  }

  idf(t: string): number {
    const n = this.chunks.length;
    const df = this.df.get(t) ?? 0;
    return Math.log(1 + (n - df + 0.5) / (df + 0.5));
  }

  /**
   * Fraction of the query's information (IDF mass) that a chunk covers, 0..1.
   * Uses accented words for Vietnamese queries with Vietnamese diacritics (so
   * "đô" != "dò" / "độ"), and folded + lightly stemmed words otherwise (so
   * Spanish "isótopo" matches "isótopos" and English "mitochondrion" matches
   * "mitochondria" while out-of-scope terms still have max IDF and trigger refusal).
   */
  coverage(query: string, chunk: Chunk): number {
    const viAccented = hasVietnameseDiacritics(query);
    const norm = (w: string) => (viAccented ? stem(w) : stem(fold(w)));
    const q = [...new Set(words(query).map(norm))];
    if (!q.length) return 0;
    const df = viAccented ? this.dfExact : this.dfFold;
    const n = this.chunks.length;
    const maxIdf = Math.log(1 + (n + 0.5) / 0.5);
    const ct = new Set(words(chunk.text + ' ' + chunk.topic).map(norm));
    let tot = 0;
    let got = 0;
    for (const t of q) {
      const d = df.get(t) ?? 0;
      const w = d ? Math.log(1 + (n - d + 0.5) / (d + 0.5)) : maxIdf;
      tot += w;
      if (ct.has(t)) got += w;
    }
    return tot ? got / tot : 0;
  }

  search(query: string, k = 5, filter?: (c: Chunk) => boolean): Hit[] {
    const q = terms(query);
    const hits: Hit[] = [];
    for (let i = 0; i < this.chunks.length; i++) {
      if (filter && !filter(this.chunks[i])) continue;
      const m = this.tf[i];
      let s = 0;
      for (const t of q) {
        const f = m.get(t);
        if (!f) continue;
        const bigram = t.includes('_') ? 1.5 : 1;
        s += bigram * this.idf(t) * ((f * (this.k1 + 1)) / (f + this.k1 * (1 - this.b + (this.b * this.len[i]) / this.avgLen)));
      }
      // matching the section heading is strong evidence the chunk is "about" the query
      if (s > 0) for (const t of new Set(q)) if (this.topicTerms[i].has(t)) s += 0.6 * this.idf(t);
      if (s > 0) hits.push({ chunk: this.chunks[i], score: s });
    }
    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, k);
  }

  /**
   * Key phrases of a passage for essay grading: acronyms (FIFO, ATP, GDP),
   * short parenthetical terms, PMI-filtered two-word compounds, and (when a
   * passage has fewer compounds, common in English/Spanish prose) highest-IDF
   * content words using per-language stopword filtering.
   */
  keywords(text: string, n = 6, lang?: DocLang): string[] {
    const docLang = lang ?? detectLang(text);
    const out: string[] = [];
    const seen = new Set<string>();
    const add = (k: string) => {
      const f = stem(fold(k.toLowerCase()));
      if (!f || seen.has(f) || [...seen].some((x) => x.includes(f) || f.includes(x))) return;
      seen.add(f);
      out.push(k);
    };
    for (const m of text.matchAll(/\b[A-Z]{2,6}\b/g)) {
      const low = m[0].toLowerCase();
      if (!SKIP_ACRONYM.has(m[0]) && !isStop(low, docLang) && !isStop(low)) add(m[0]);
    }
    for (const m of text.matchAll(/\(([a-zA-Z][a-zA-Z0-9 -]{2,26})\)/g)) {
      const inner = m[1].trim();
      const parts = inner.split(/\s+/);
      const first = parts[0].toLowerCase();
      if (parts.length <= 3 && !isStop(first, docLang) && !isStop(first) && !SKIP_WORD.has(first)) add(inner);
    }
    const toks = [...nfc(text).toLowerCase().matchAll(/[\p{L}\p{N}]+/gu)].map((m) => m[0]);
    const cands = new Map<string, { phrase: string; w: number }>();
    for (let i = 0; i + 1 < toks.length; i++) {
      const a = toks[i], b = toks[i + 1];
      if (
        isStop(a, docLang) || isStop(b, docLang) ||
        SKIP_WORD.has(a) || SKIP_WORD.has(b) ||
        FILLER.has(a + ' ' + b) ||
        /\d/.test(a + b) || a.length < 2 || b.length < 2
      ) continue;
      const fa = stem(fold(a)), fb = stem(fold(b));
      const key = fa + '_' + fb;
      // keep real compounds only: seen in >=2 chunks and strongly associated (PMI)
      const dab = this.df.get(key) ?? 0;
      const da = this.dfFold.get(fa) ?? 1, db = this.dfFold.get(fb) ?? 1;
      if (dab < 2 || Math.log((dab * this.chunks.length) / (da * db)) < 1.2) continue;
      const w = this.idf(key);
      const prev = cands.get(key);
      cands.set(key, { phrase: a + ' ' + b, w: (prev?.w ?? 0) + w });
    }
    for (const c of [...cands.values()].sort((x, y) => y.w - x.w)) {
      if (out.length >= n) break;
      add(c.phrase);
    }
    // Fallback to highest-IDF single content words (especially useful for English/Spanish)
    if (out.length < n && docLang !== 'vi') {
      const singles = new Map<string, { word: string; w: number }>();
      for (const tok of toks) {
        if (
          tok.length < 5 ||
          /\d/.test(tok) ||
          isStop(tok, docLang) ||
          SKIP_WORD.has(tok) ||
          /(?:ly|mente)$/.test(tok)
        ) continue;
        const f = stem(fold(tok));
        const d = this.dfFold.get(f) ?? 0;
        if (!d) continue;
        const w = Math.log(1 + (this.chunks.length - d + 0.5) / (d + 0.5));
        const prev = singles.get(f);
        if (!prev || w > prev.w) singles.set(f, { word: tok, w });
      }
      for (const s of [...singles.values()].sort((x, y) => y.w - x.w)) {
        if (out.length >= n) break;
        add(s.word);
      }
    }
    return out.slice(0, n);
  }
}

export function buildIndex(docs: DocRec[]): Bm25Index {
  return new Bm25Index(docs.filter((d) => !d.isExam).flatMap(chunkDoc));
}
