// Grounded answering. Offline mode is purely extractive: every sentence in the
// answer IS a verbatim sentence from the student's documents, with its page.
// LLM mode may paraphrase, but only from numbered passages, and any citation
// that doesn't point at a provided passage is dropped.
import type { Bm25Index, Hit } from './search';
import { sentences, terms } from './text';
import type { Answer, Chunk, Citation } from './types';
import type { LlmProvider } from './llm';

export const MIN_COVERAGE = 0.5;

function cite(n: number, c: Chunk, start = c.start, end = c.end, snippet = c.text): Citation {
  return { n, chunkId: c.id, docId: c.docId, docName: c.docName, page: c.page, topic: c.topic, snippet, start, end };
}

const CX_INTENT = /(độ phức tạp|phức tạp|complexity|big.?o|bao lâu|tốn bao nhiêu|nhanh hay chậm)/i;
const DEF_RE = /\b(là gì|là sao|nghĩa là|định nghĩa|what is|define)\b/i;

export function answerOffline(index: Bm25Index, question: string): Answer {
  const hits: Hit[] = index.search(question, 6);
  if (!hits.length) return notFound([], 0);
  const best = Math.max(...hits.map((h) => index.coverage(question, h.chunk)));
  if (best < MIN_COVERAGE) return notFound(hits, best);

  const qTerms = new Set(terms(question));
  // If the question names a section ("... của sắp xếp trộn"), answer from that section.
  const qWords = new Set(terms(question).filter((t) => !t.includes('_')));
  let focus = '';
  for (const tp of new Set(index.chunks.map((c) => c.topic))) {
    const tw = terms(tp).filter((t) => !t.includes('_') && !/^\d+$/.test(t));
    if (tw.length && tw.every((t) => qWords.has(t)) && tw.join(' ').length > focus.length) focus = tp;
  }
  if (focus) {
    const fh = index.search(question, 6, (c) => c.topic === focus);
    if (fh.length) hits.splice(0, hits.length, ...fh);
  }
  const wantDef = DEF_RE.test(question);
  const wantCx = CX_INTENT.test(question);
  type Cand = { c: Chunk; s: { text: string; start: number; end: number }; score: number; cov: number };
  const cands: Cand[] = [];
  const topHit = hits[0].score;
  hits.forEach((h, rank) => {
    // only passages close to the best one: keeps the answer on one subject
    if (!focus && h.score < topHit * 0.6) return;
    const topicTerms = new Set(terms(h.chunk.topic));
    for (const s of sentences(h.chunk.text)) {
      const st = terms(s.text);
      let m = 0;
      for (const t of new Set(st)) if (qTerms.has(t)) m += index.idf(t) * (t.includes('_') ? 1.5 : 1);
      // query words found in the section heading count for the sentence too
      for (const t of qTerms) if (!st.includes(t) && topicTerms.has(t)) m += 0.5 * index.idf(t);
      if (!m) continue;
      // how much of the question's information this sentence (in its section) covers
      const cov = index.coverage(question, { ...h.chunk, text: s.text });
      let score = m / Math.sqrt(8 + st.length) + h.score * 0.08 - rank * 0.05;
      if (wantDef && /\slà\s/.test(s.text)) score *= 1.35;
      if (wantCx && /O\(/.test(s.text)) score *= 1.6;
      // fragments split by a page break are poor lead sentences
      if (!/[.!?:]$/.test(s.text) || !/^[\p{Lu}\d]/u.test(s.text)) score *= 0.75;
      cands.push({ c: h.chunk, s: { text: s.text, start: h.chunk.start + s.start, end: h.chunk.start + s.end }, score, cov });
    }
  });
  const bestCov = Math.max(0, ...cands.map((c) => c.cov));
  const pool = cands.filter((c) => c.cov >= bestCov * 0.6).map((c) => ({ ...c, score: c.score * (0.5 + c.cov) }));
  pool.sort((a, b) => b.score - a.score);
  const top = pool[0]?.score ?? 0;
  let picked: Cand[] = [];
  for (const c of pool) {
    if (picked.length >= 3) break;
    if (c.score < top * 0.45) break;
    if (picked.some((p) => p.s.text === c.s.text)) continue;
    picked.push(c);
  }
  // A sentence cut by a page break continues on the next page (or began on the
  // previous one): include the other fragment and cite both pages.
  const keyOf = (c: Cand) => `${c.c.docId}:${c.c.page}:${c.s.start}`;
  const extra: Cand[] = [];
  for (const p of picked) {
    if (!/[.!?:]$/.test(p.s.text) && p.s.end === p.c.end) {
      const next = index.chunks.find((c) => c.docId === p.c.docId && c.page === p.c.page + 1 && c.start <= 1);
      const first = next && sentences(next.text)[0];
      if (next && first && !/^\p{Lu}/u.test(first.text))
        extra.push({ c: next, s: { text: first.text, start: next.start + first.start, end: next.start + first.end }, score: p.score, cov: p.cov });
    }
    if (!/^[\p{Lu}\d]/u.test(p.s.text) && p.s.start === p.c.start && p.c.start <= 1) {
      const prevs = index.chunks.filter((c) => c.docId === p.c.docId && c.page === p.c.page - 1);
      const prev = prevs[prevs.length - 1];
      const ss = prev && sentences(prev.text);
      const last = ss?.[ss.length - 1];
      if (prev && last && !/[.!?:]$/.test(last.text))
        extra.push({ c: prev, s: { text: last.text, start: prev.start + last.start, end: prev.start + last.end }, score: p.score, cov: p.cov });
    }
  }
  const seen = new Set<string>();
  picked = [...picked, ...extra].filter((c) => (seen.has(keyOf(c)) ? false : (seen.add(keyOf(c)), true)));
  // present in document order so the answer reads naturally
  const ord = (c: Cand) => `${c.c.docId}|${String(c.c.page).padStart(4, '0')}|${String(c.s.start).padStart(6, '0')}`;
  picked.sort((a, b) => ord(a).localeCompare(ord(b)));
  const citations: Citation[] = [];
  const parts = picked.map((p) => {
    let n = citations.findIndex((x) => x.chunkId === p.c.id && x.start === p.s.start) + 1;
    if (!n) {
      n = citations.length + 1;
      citations.push(cite(n, p.c, p.s.start, p.s.end, p.s.text));
    }
    return { text: p.s.text, cites: [n] };
  });
  return { status: 'answered', mode: 'offline', parts, citations, confidence: Math.min(1, best) };
}

function notFound(hits: Hit[], conf: number): Answer {
  return {
    status: 'not_found',
    mode: 'offline',
    parts: [],
    citations: hits.slice(0, 3).map((h, i) => cite(i + 1, h.chunk)),
    confidence: conf,
  };
}

export function groundedPrompt(question: string, passages: Chunk[], lang: 'vi' | 'en'): string {
  const ctx = passages.map((c, i) => `[${i + 1}] (${c.docName}, trang ${c.page}, mục "${c.topic}")\n${c.text}`).join('\n\n');
  return [
    'You are a study assistant. Answer ONLY using the numbered passages from the student\'s own lecture materials.',
    'Rules: (1) Every sentence must end with one or more citations like [1] or [2][3] referring to the passages.',
    '(2) If the passages do not contain the answer, reply exactly: NOT_FOUND',
    '(3) Do not add facts that are not in the passages. Be concise (max 5 sentences).',
    `(4) Answer in ${lang === 'vi' ? 'Vietnamese' : 'English'}.`,
    '',
    'PASSAGES:',
    ctx,
    '',
    `QUESTION: ${question}`,
  ].join('\n');
}

/** Parse "[n]" citations out of model text; drop any that don't map to a passage. */
export function parseCitedText(text: string, nPassages: number): { parts: { text: string; cites: number[] }[]; dropped: number } {
  let dropped = 0;
  const parts: { text: string; cites: number[] }[] = [];
  const re = /([^[\]]+?)((?:\s*\[\d+\])+)|([^[\]]+$)/g;
  for (const m of text.trim().matchAll(re)) {
    const body = (m[1] ?? m[3] ?? '').trim();
    const cites: number[] = [];
    for (const n of (m[2] ?? '').matchAll(/\[(\d+)\]/g)) {
      const k = Number(n[1]);
      if (k >= 1 && k <= nPassages) {
        if (!cites.includes(k)) cites.push(k);
      } else dropped++;
    }
    if (body.replace(/[.,;:\s]/g, '')) parts.push({ text: body, cites });
  }
  return { parts, dropped };
}

export async function answerWithLlm(index: Bm25Index, question: string, llm: LlmProvider, lang: 'vi' | 'en'): Promise<Answer> {
  const hits = index.search(question, 6);
  const offline = answerOffline(index, question);
  if (!hits.length) return offline;
  const passages = hits.map((h) => h.chunk);
  const raw = await llm.generate(groundedPrompt(question, passages, lang));
  if (/NOT_FOUND/.test(raw)) return { ...notFound(hits, 0), mode: 'llm' };
  const { parts, dropped } = parseCitedText(raw, passages.length);
  const used = new Set(parts.flatMap((p) => p.cites));
  if (!used.size) return { ...offline, note: 'llm_uncited' };
  // renumber to only the passages actually cited
  const order = [...used].sort((a, b) => a - b);
  const remap = new Map(order.map((k, i) => [k, i + 1]));
  const citations = order.map((k, i) => cite(i + 1, passages[k - 1]));
  return {
    status: 'answered',
    mode: 'llm',
    parts: parts.map((p) => ({ text: p.text, cites: p.cites.map((c) => remap.get(c)!) })),
    citations,
    confidence: offline.confidence,
    note: dropped ? `dropped_${dropped}` : undefined,
  };
}
