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

const DEF_RE = /\b(là gì|là sao|nghĩa là|định nghĩa|what is|define)\b/i;

export function answerOffline(index: Bm25Index, question: string): Answer {
  const hits = index.search(question, 6);
  if (!hits.length) return notFound([], 0);
  const best = Math.max(...hits.map((h) => index.coverage(question, h.chunk)));
  if (best < MIN_COVERAGE) return notFound(hits, best);

  const qTerms = new Set(terms(question));
  const wantDef = DEF_RE.test(question);
  type Cand = { c: Chunk; s: { text: string; start: number; end: number }; score: number };
  const cands: Cand[] = [];
  hits.forEach((h, rank) => {
    for (const s of sentences(h.chunk.text)) {
      const st = terms(s.text);
      let m = 0;
      for (const t of new Set(st)) if (qTerms.has(t)) m += index.idf(t) * (t.includes('_') ? 1.5 : 1);
      if (!m) continue;
      let score = m / Math.sqrt(8 + st.length) + h.score * 0.08 - rank * 0.05;
      if (wantDef && /\slà\s/.test(s.text)) score *= 1.35;
      cands.push({ c: h.chunk, s: { text: s.text, start: h.chunk.start + s.start, end: h.chunk.start + s.end }, score });
    }
  });
  cands.sort((a, b) => b.score - a.score);
  const top = cands[0]?.score ?? 0;
  const picked: Cand[] = [];
  for (const c of cands) {
    if (picked.length >= 3) break;
    if (c.score < top * 0.55) break;
    if (picked.some((p) => p.s.text === c.s.text)) continue;
    picked.push(c);
  }
  // present in document order so the answer reads naturally
  picked.sort((a, b) => (a.c.docId + a.c.page.toString().padStart(4, '0') + a.s.start.toString().padStart(6, '0')).localeCompare(b.c.docId + b.c.page.toString().padStart(4, '0') + b.s.start.toString().padStart(6, '0')));
  // A sentence cut by a page break continues on the next page: cite both pages.
  const extra: Cand[] = [];
  for (const p of picked) {
    if (/[.!?:]$/.test(p.s.text) || p.s.end !== p.c.end) continue;
    const next = index.chunks.find((c) => c.docId === p.c.docId && c.page === p.c.page + 1);
    const first = next && sentences(next.text)[0];
    if (next && first && next.start <= 1 && !/^\p{Lu}/u.test(first.text)) {
      extra.push({ c: next, s: { text: first.text, start: next.start + first.start, end: next.start + first.end }, score: p.score });
    }
  }
  for (const e of extra) {
    const at = picked.findIndex((p) => p.c.docId === e.c.docId && p.c.page === e.c.page - 1 && p.s.end === p.c.end);
    picked.splice(at + 1, 0, e);
  }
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
