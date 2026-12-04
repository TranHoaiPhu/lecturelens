// Chunking + BM25 retrieval over the student's own documents only.
import { sentences, terms, fold, words, nfc, isStop } from './text';

const FILLER = new Set(['chẳng hạn', 'ví dụ', 'có thể', 'sau đó', 'nghĩa là', 'thường dùng', 'trường hợp', 'phần tử', 'thao tác', 'cấu trúc', 'dữ liệu', 'thuật toán', 'độ phức', 'phức tạp']);
import type { Chunk, DocRec } from './types';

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
      // the section topic is indexed too, so "ngăn xếp" finds its section
      const isTitle = c.topic === c.docTitle;
      const ts = terms(c.text + (isTitle ? '' : ' ' + c.topic));
      const ws = words(c.text + (isTitle ? '' : ' ' + c.topic));
      for (const w of new Set(ws)) this.dfExact.set(w, (this.dfExact.get(w) ?? 0) + 1);
      for (const w of new Set(ws.map(fold))) this.dfFold.set(w, (this.dfFold.get(w) ?? 0) + 1);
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
   * Uses accented words when the query has diacritics (so "đô" != "dò") and
   * folded words otherwise. Words absent from the course weigh the most: a
   * question about "thủ đô" is not answered by a passage about "phương pháp".
   */
  coverage(query: string, chunk: Chunk): number {
    const accented = fold(query) !== query;
    const norm = (w: string) => (accented ? w : fold(w));
    const q = [...new Set(words(query).map(norm))];
    if (!q.length) return 0;
    const df = accented ? this.dfExact : this.dfFold;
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
   * Key phrases of a passage for grading: acronyms (FIFO), English terms in
   * parentheses, and the highest-IDF two-syllable compounds ("chốt", "phân hoạch").
   */
  keywords(text: string, n = 6): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    const add = (k: string) => {
      const f = fold(k.toLowerCase());
      if (!seen.has(f) && ![...seen].some((x) => x.includes(f) || f.includes(x))) {
        seen.add(f);
        out.push(k);
      }
    };
    for (const m of text.matchAll(/\b[A-Z]{2,6}\b/g)) add(m[0]);
    for (const m of text.matchAll(/\(([a-zA-Z][a-zA-Z -]{2,30})\)/g)) add(m[1]);
    const toks = [...nfc(text).toLowerCase().matchAll(/[\p{L}\p{N}]+/gu)].map((m) => m[0]);
    const cands = new Map<string, { phrase: string; w: number }>();
    for (let i = 0; i + 1 < toks.length; i++) {
      const a = toks[i], b = toks[i + 1];
      if (isStop(a) || isStop(b) || FILLER.has(a + ' ' + b) || /\d/.test(a + b) || a.length < 2 || b.length < 2) continue;
      const key = fold(a) + '_' + fold(b);
      // keep real compounds only: seen in >=2 chunks and strongly associated (PMI)
      const dab = this.df.get(key) ?? 0;
      const da = this.dfFold.get(fold(a)) ?? 1, db = this.dfFold.get(fold(b)) ?? 1;
      if (dab < 2 || Math.log((dab * this.chunks.length) / (da * db)) < 1.2) continue;
      const w = this.idf(key);
      const prev = cands.get(key);
      cands.set(key, { phrase: a + ' ' + b, w: (prev?.w ?? 0) + w });
    }
    for (const c of [...cands.values()].sort((x, y) => y.w - x.w)) {
      if (out.length >= n) break;
      add(c.phrase);
    }
    return out.slice(0, n);
  }
}

export function buildIndex(docs: DocRec[]): Bm25Index {
  return new Bm25Index(docs.filter((d) => !d.isExam).flatMap(chunkDoc));
}
