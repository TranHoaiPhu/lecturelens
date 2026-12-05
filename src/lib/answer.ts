// Grounded answering. Offline mode is purely extractive: every sentence in the
// answer IS a verbatim sentence from the student's documents, with its page.
// Hybrid mode adds on-device multilingual embeddings for cross-language retrieval
// and sentence scoring, still strictly extractive and verbatim offline.
// LLM mode may paraphrase, but only from numbered passages, and any citation
// that doesn't point at a provided passage is dropped.
import type { Bm25Index, Hit } from './search';
import { sentences, terms } from './text';
import type { Answer, Chunk, Citation } from './types';
import type { LlmProvider } from './llm';
import { LOCALE_INFO, type Lang } from './lang';
import type { Embedder } from './embedder';
import { cosineSim, hybridRank, passageText, semanticThreshold, type HybridHit } from './hybrid';

export const MIN_COVERAGE = 0.5;

function cite(n: number, c: Chunk, start = c.start, end = c.end, snippet = c.text): Citation {
  return { n, chunkId: c.id, docId: c.docId, docName: c.docName, page: c.page, topic: c.topic, snippet, start, end };
}

const CX_INTENT =
  /(độ phức tạp|phức tạp|complexity|big.?o|bao lâu|tốn bao nhiêu|nhanh hay chậm|worst.?case|best.?case|average.?case|trường hợp xấu nhất|trường hợp tốt nhất|trường hợp trung bình)/i;
const DEF_RE = /(?:là gì|là sao|nghĩa là|định nghĩa|what is|what are|what does .+ (?:do|mean|state)|define|qué es|qué son|que es|que son|definición|qué significa|que significa)/i;

interface Cand {
  c: Chunk;
  s: { text: string; start: number; end: number };
  score: number;
  cov: number;
}

function findLexicalFocus(index: Bm25Index, question: string): string {
  // If the question names a section ("... của sắp xếp trộn", "market equilibrium", "third law"), answer from that section.
  const qWords = new Set(terms(question).filter((t) => !t.includes('_')));
  let focus = '';
  let focusLen = 0;
  for (const tp of new Set(index.chunks.map((c) => c.topic))) {
    const tw = terms(tp).filter((t) => !t.includes('_') && !/^\d+$/.test(t));
    if (tw.length && tw.every((t) => qWords.has(t)) && tw.join(' ').length > focusLen) {
      focus = tp;
      focusLen = tw.join(' ').length;
    } else if (tp.includes(':')) {
      const head = tp.split(':')[0];
      const hw = terms(head).filter((t) => !t.includes('_') && !/^\d+$/.test(t));
      if (hw.length >= 2 && hw.every((t) => qWords.has(t)) && hw.join(' ').length > focusLen) {
        focus = tp;
        focusLen = hw.join(' ').length;
      }
    }
  }
  return focus;
}

/**
 * A sentence cut by a page break continues on the next page (or began on the
 * previous one): include the other fragment and cite both pages.
 */
function finalizeExtractive(index: Bm25Index, pickedIn: Cand[], confidence: number, semantic?: boolean): Answer {
  const keyOf = (c: Cand) => `${c.c.docId}:${c.c.page}:${c.s.start}`;
  const extra: Cand[] = [];
  for (const p of pickedIn) {
    if (!/[.!?:]$/.test(p.s.text) && p.s.end === p.c.end) {
      const next = index.chunks.find((c) => c.docId === p.c.docId && c.page === p.c.page + 1 && c.start <= 1);
      const first = next && sentences(next.text)[0];
      if (next && first && !/^\p{Lu}/u.test(first.text))
        extra.push({
          c: next,
          s: { text: first.text, start: next.start + first.start, end: next.start + first.end },
          score: p.score,
          cov: p.cov,
        });
    }
    if (!/^[\p{Lu}\d]/u.test(p.s.text) && p.s.start === p.c.start && p.c.start <= 1) {
      const prevs = index.chunks.filter((c) => c.docId === p.c.docId && c.page === p.c.page - 1);
      const prev = prevs[prevs.length - 1];
      const ss = prev && sentences(prev.text);
      const last = ss?.[ss.length - 1];
      if (prev && last && !/[.!?:]$/.test(last.text))
        extra.push({
          c: prev,
          s: { text: last.text, start: prev.start + last.start, end: prev.start + last.end },
          score: p.score,
          cov: p.cov,
        });
    }
  }
  const seen = new Set<string>();
  const picked = [...pickedIn, ...extra].filter((c) => (seen.has(keyOf(c)) ? false : (seen.add(keyOf(c)), true)));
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
  return {
    status: 'answered',
    mode: 'offline',
    ...(semantic !== undefined ? { semantic } : {}),
    parts,
    citations,
    confidence: Math.min(1, confidence),
  };
}

export function answerOffline(index: Bm25Index, question: string): Answer {
  const hits: Hit[] = index.search(question, 6);
  if (!hits.length) return notFound([], 0);
  const best = Math.max(...hits.map((h) => index.coverage(question, h.chunk)));
  if (best < MIN_COVERAGE) return notFound(hits, best);

  const qTerms = new Set(terms(question));
  const focus = findLexicalFocus(index, question);
  if (focus) {
    const fh = index.search(question, 6, (c) => c.topic === focus);
    if (fh.length) hits.splice(0, hits.length, ...fh);
  }
  const wantDef = DEF_RE.test(question);
  const wantCx = CX_INTENT.test(question);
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
      if (wantDef && /\s(?:là|is|are|es|son|means?|refers? to|se denomina|se llaman?|generates?|states?)\s/i.test(s.text)) score *= 1.35;
      if (wantCx && /O\(/.test(s.text)) score *= 1.6;
      // fragments split by a page break are poor lead sentences
      if (!/[.!?:]$/.test(s.text) || !/^[\p{Lu}\d]/u.test(s.text)) score *= 0.75;
      cands.push({ c: h.chunk, s: { text: s.text, start: h.chunk.start + s.start, end: h.chunk.start + s.end }, score, cov });
    }
  });
  const bestCov = Math.max(0, ...cands.map((c) => c.cov));
  const pool = cands.filter((c) => c.cov >= bestCov * (focus ? 0.55 : 0.6)).map((c) => ({ ...c, score: c.score * (0.5 + c.cov) }));
  pool.sort((a, b) => b.score - a.score);
  const top = pool[0]?.score ?? 0;
  const picked: Cand[] = [];
  for (const c of pool) {
    if (picked.length >= 3) break;
    if (c.score < top * 0.45) break;
    if (picked.some((p) => p.s.text === c.s.text)) continue;
    picked.push(c);
  }
  return finalizeExtractive(index, picked, best);
}

export interface SemanticOptions {
  embedder: Embedder;
  vectors: ReadonlyMap<string, Float32Array>;
}

/**
 * Hybrid extractive Q&A combining BM25 and on-device multilingual embeddings.
 * Answers remain strictly extractive and verbatim with exact page offsets.
 * Falls back silently to BM25 (`semantic: false`) if the embedder is unavailable or errors.
 */
export async function answerHybrid(index: Bm25Index, question: string, semantic?: SemanticOptions | null): Promise<Answer> {
  if (!semantic || !semantic.vectors.size || !index.chunks.length) {
    return { ...answerOffline(index, question), semantic: false };
  }

  let qVec: Float32Array;
  try {
    const vecs = await semantic.embedder.embed([question], 'query');
    if (!vecs[0]?.length) return { ...answerOffline(index, question), semantic: false };
    qVec = vecs[0];
  } catch {
    return { ...answerOffline(index, question), semantic: false };
  }

  let hits: HybridHit[] = hybridRank(index, question, qVec, semantic.vectors, 6);
  if (!hits.length) return notFound([], 0);

  const bestCov = Math.max(...hits.map((h) => h.coverage));
  const bestSemHit = hits.reduce((best, h) => (h.semantic > best.semantic ? h : best), hits[0]);
  const thresh = semanticThreshold(question, bestSemHit.chunk.text);
  const lexPass = bestCov >= MIN_COVERAGE;
  const semPass = bestSemHit.semantic >= thresh;

  if (!lexPass && !semPass) {
    return notFound(
      hits.map((h) => ({ chunk: h.chunk, score: h.score })),
      bestCov,
    );
  }

  const focus = findLexicalFocus(index, question);
  if (focus) {
    const fh = hybridRank(index, question, qVec, semantic.vectors, 6, (c) => c.topic === focus);
    if (fh.length) hits = fh;
  }

  // Keep subject-coherent candidate chunks. When the top hit belongs to a real section
  // (not the document title metadata), include sibling chunks of that section so
  // cross-language questions (e.g. matching "(quicksort)" in paragraph 1) can still
  // select the exact answering sentence in paragraph 2 ("Trường hợp xấu nhất là O(n²)").
  const topHit = hits[0];
  const topTopic = topHit.chunk.topic;
  const keptChunks: { chunk: Chunk; hit?: HybridHit; rank: number }[] = [];
  const seenChunk = new Set<string>();
  const addChunk = (chunk: Chunk, rank: number, hit?: HybridHit) => {
    if (seenChunk.has(chunk.id)) return;
    seenChunk.add(chunk.id);
    keptChunks.push({ chunk, hit, rank });
  };

  if (focus) {
    hits.forEach((h, i) => addChunk(h.chunk, i, h));
  } else if (lexPass) {
    hits.forEach((h, i) => {
      if (h.score >= topHit.score * 0.6 || (h.chunk.topic === topTopic && h.semantic >= topHit.semantic - 0.03)) {
        addChunk(h.chunk, i, h);
      }
    });
  } else {
    const topSem = topHit.semantic;
    hits.forEach((h, i) => {
      if (h.chunk.topic === topTopic && h.semantic >= topSem - 0.05) addChunk(h.chunk, i, h);
      else if (h.semantic >= topSem - 0.015) addChunk(h.chunk, i, h);
    });
    if (topTopic && topTopic !== topHit.chunk.docTitle) {
      for (const c of index.chunks) {
        if (c.docId === topHit.chunk.docId && c.topic === topTopic) {
          addChunk(c, keptChunks.length);
        }
      }
    }
  }

  // Gather candidate verbatim sentences from kept chunks
  interface RawSent {
    c: Chunk;
    s: { text: string; start: number; end: number };
    rank: number;
    chunkScore: number;
    chunkSem: number;
  }
  const rawSents: RawSent[] = [];
  for (const kc of keptChunks) {
    for (const s of sentences(kc.chunk.text)) {
      rawSents.push({
        c: kc.chunk,
        s: { text: s.text, start: kc.chunk.start + s.start, end: kc.chunk.start + s.end },
        rank: kc.rank,
        chunkScore: kc.hit?.bm25 ?? 0,
        chunkSem: kc.hit?.semantic ?? cosineSim(qVec, semantic.vectors.get(kc.chunk.id) ?? qVec),
      });
    }
  }
  if (!rawSents.length) return { ...answerOffline(index, question), semantic: false };

  // Score candidate sentences with the on-device embedder
  let sentSims: number[];
  try {
    const sentVecs = await semantic.embedder.embed(
      rawSents.map((r) => passageText({ text: r.s.text, topic: r.c.topic, docTitle: r.c.docTitle })),
      'passage',
    );
    sentSims = sentVecs.map((v) => cosineSim(qVec, v));
  } catch {
    return { ...answerOffline(index, question), semantic: false };
  }

  const qTerms = new Set(terms(question));
  const wantDef = DEF_RE.test(question);
  const wantCx = CX_INTENT.test(question);
  const minS = Math.min(...sentSims);
  const maxS = Math.max(...sentSims);
  const span = Math.max(0.02, maxS - minS);

  let picked: Cand[] = [];
  if (lexPass) {
    // Same-language / lexical-coverage pass: preserve proven lexical scoring,
    // augmented with semantic sentence similarity so paraphrases rank higher.
    const cands: Cand[] = [];
    rawSents.forEach((r, idx) => {
      const st = terms(r.s.text);
      const topicTerms = new Set(terms(r.c.topic));
      let m = 0;
      for (const t of new Set(st)) if (qTerms.has(t)) m += index.idf(t) * (t.includes('_') ? 1.5 : 1);
      for (const t of qTerms) if (!st.includes(t) && topicTerms.has(t)) m += 0.5 * index.idf(t);
      const semNorm = (sentSims[idx] - minS) / span;
      if (!m && sentSims[idx] < thresh) return;
      const cov = index.coverage(question, { ...r.c, text: r.s.text });
      let score = m / Math.sqrt(8 + st.length) + r.chunkScore * 0.08 - r.rank * 0.05 + semNorm * 0.45;
      if (wantDef && /\slà\s/i.test(r.s.text)) score *= 1.35;
      if (wantCx && /O\(/.test(r.s.text)) score *= 1.6;
      if (!/[.!?:]$/.test(r.s.text) || !/^[\p{Lu}\d]/u.test(r.s.text)) score *= 0.75;
      cands.push({ c: r.c, s: r.s, score, cov });
    });
    const bestSentCov = Math.max(0, ...cands.map((c) => c.cov));
    const pool = cands
      .filter((c) => c.cov >= bestSentCov * 0.6)
      .map((c) => ({ ...c, score: c.score * (0.5 + c.cov) }));
    pool.sort((a, b) => b.score - a.score);
    const top = pool[0]?.score ?? 0;
    for (const c of pool) {
      if (picked.length >= 3) break;
      if (c.score < top * 0.45) break;
      if (picked.some((p) => p.s.text === c.s.text)) continue;
      picked.push(c);
    }
  } else {
    // Cross-language / semantic-driven sentence selection (verbatim, never translated)
    const cands: (Cand & { sentSim: number })[] = rawSents.map((r, idx) => {
      const sentSim = sentSims[idx];
      let score = (sentSim - minS) / span;
      if (wantCx && /O\(/.test(r.s.text)) score += 0.35;
      if (wantDef && (/\slà\s/i.test(r.s.text) || /\bis\b/i.test(r.s.text))) score += 0.2;
      if (!/[.!?:]$/.test(r.s.text) || !/^[\p{Lu}\d]/u.test(r.s.text)) score *= 0.75;
      return { c: r.c, s: r.s, score, cov: 0, sentSim };
    });
    cands.sort((a, b) => b.score - a.score || b.sentSim - a.sentSim);
    const top = cands[0]?.score ?? 0;
    for (const c of cands) {
      if (picked.length >= 3) break;
      if (picked.length > 0 && (c.score < top * 0.72 || c.sentSim < maxS - 0.035)) break;
      if (picked.some((p) => p.s.text === c.s.text)) continue;
      picked.push(c);
    }
  }

  if (!picked.length) {
    // Safety net: pick highest-similarity sentence verbatim
    let bestIdx = 0;
    for (let i = 1; i < sentSims.length; i++) if (sentSims[i] > sentSims[bestIdx]) bestIdx = i;
    const r = rawSents[bestIdx];
    picked = [{ c: r.c, s: r.s, score: sentSims[bestIdx], cov: 0 }];
  }

  const semConf = semPass ? Math.min(0.98, Math.max(0.6, 0.6 + ((bestSemHit.semantic - thresh) / 0.12) * 0.38)) : 0;
  const confidence = Math.min(1, Math.max(lexPass ? bestCov : 0, semConf));
  return finalizeExtractive(index, picked, confidence, true);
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

export function groundedPrompt(question: string, passages: Chunk[], lang: Lang): string {
  const ctx = passages.map((c, i) => `[${i + 1}] (${c.docName}, p. ${c.page}, section "${c.topic}")\n${c.text}`).join('\n\n');
  return [
    'You are a study assistant. Answer ONLY using the numbered passages from the student\'s own lecture materials.',
    'Rules: (1) Every sentence must end with one or more citations like [1] or [2][3] referring to the passages.',
    '(2) If the passages do not contain the answer, reply exactly: NOT_FOUND',
    '(3) Do not add facts that are not in the passages. Be concise (max 5 sentences).',
    `(4) Answer in ${LOCALE_INFO[lang].englishName}.`,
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

export async function answerWithLlm(
  index: Bm25Index,
  question: string,
  llm: LlmProvider,
  lang: Lang,
  semantic?: SemanticOptions | null,
): Promise<Answer> {
  let hits: Hit[] = index.search(question, 6);
  let usedSemantic = false;
  if (semantic && semantic.vectors.size && index.chunks.length) {
    try {
      const [qv] = await semantic.embedder.embed([question], 'query');
      if (qv?.length) {
        const hh = hybridRank(index, question, qv, semantic.vectors, 6);
        if (hh.length) {
          hits = hh.map((h) => ({ chunk: h.chunk, score: h.score }));
          usedSemantic = true;
        }
      }
    } catch {
      // Fall back to BM25 hits
    }
  }
  const offline = usedSemantic ? await answerHybrid(index, question, semantic) : answerOffline(index, question);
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
    ...(usedSemantic ? { semantic: true } : {}),
    parts: parts.map((p) => ({ text: p.text, cites: p.cites.map((c) => remap.get(c)!) })),
    citations,
    confidence: offline.confidence,
    note: dropped ? `dropped_${dropped}` : undefined,
  };
}
