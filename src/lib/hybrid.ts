// Pure, testable hybrid retrieval (BM25 + dense cosine similarity), calibrated
// multilingual refusal thresholds, and batched vector caching.
import type { Bm25Index } from './search';
import type { Chunk } from './types';
import type { Embedder } from './embedder';

// Calibrated with `node scripts/calibrate-embeddings.mjs` on Xenova/multilingual-e5-small
// (dtype: 'q8', mean pooling + L2 normalize, "query: "/"passage: " prefixes) over the
// 40-chunk Vietnamese DSA sample PDFs + an English mirror corpus, then verified in
// Chrome onnxruntime-web WASM (which runs ~0.006..0.010 higher than onnxruntime-node q8):
//   Same-language (VI -> VI, Node): in-scope 0.8403..0.9253 (mean 0.8970),
//                                   out-of-scope 0.7572..0.8237 (mean 0.7958).
//   Same-language (EN -> EN, Node): in-scope 0.8383..0.8987, out-of-scope 0.7129..0.8026.
//   Cross-language (EN -> VI, Node): in-scope 0.7620..0.8314 (mean 0.8012;
//                                    "What is the worst case of quicksort?" = 0.8093),
//                                    out-of-scope 0.7038..0.7827 (mean 0.7537;
//                                    "What is the capital of France?" = 0.7038,
//                                    "How do I bake bread?" = 0.7742 Node / ~0.785 Chrome WASM).
//   Cross-language (VI -> EN, Node): in-scope 0.7600..0.8274, out-of-scope 0.6646..0.7494.
// multilingual-e5-small exhibits a ~0.05 same-language cosine offset; adding ~0.010 margin
// above Node out-of-scope max accounts for WASM q8 drift and keeps refusal precision 100%.
export const SAME_LANG_SIM_THRESHOLD = 0.84;
export const CROSS_LANG_SIM_THRESHOLD = 0.795;

const SEM_WEIGHT = 0.65;
const BM25_WEIGHT = 0.35;

const VI_DIACRITIC_RE = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;
const VI_ASCII_RE = /\b(cua|khong|nhung|trong|duoc|nhu|the nao|la gi|cac|mot|nguoi|nay|voi|cho|tai sao|lam sao|bao nhieu|hoat dong|thu do)\b/i;

export type LangBucket = 'vi' | 'cjk' | 'cyrillic' | 'latin';

/** Coarse language/script bucket used to pick same-language vs cross-language threshold. */
export function langBucket(text: string): LangBucket {
  if (VI_DIACRITIC_RE.test(text) || VI_ASCII_RE.test(text)) return 'vi';
  if (/[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/.test(text)) return 'cjk';
  if (/[\u0400-\u04ff]/.test(text)) return 'cyrillic';
  return 'latin';
}

export function semanticThreshold(query: string, chunkText: string): number {
  return langBucket(query) === langBucket(chunkText) ? SAME_LANG_SIM_THRESHOLD : CROSS_LANG_SIM_THRESHOLD;
}

/** Canonical passage string embedded and hashed for a chunk (includes section heading context). */
export function passageText(chunk: Pick<Chunk, 'text' | 'topic' | 'docTitle'>): string {
  return chunk.topic && chunk.topic !== chunk.docTitle ? `${chunk.topic}: ${chunk.text}` : chunk.text;
}

/** Cosine similarity between two embedding vectors (-1..1). */
export function cosineSim(a: Float32Array, b: Float32Array): number {
  const len = Math.min(a.length, b.length);
  if (!len) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    const x = a[i];
    const y = b[i];
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

export interface HybridHit {
  chunk: Chunk;
  score: number;
  bm25: number;
  semantic: number;
  coverage: number;
}

/**
 * Combine BM25 lexical search with dense cosine similarity via a min-max
 * normalised weighted sum (semantic 0.65 + coverage-weighted BM25 0.35).
 * Weighting the BM25 term by lexical IDF coverage ensures strong same-language
 * matches get boosted while a spurious 1-word overlap cannot outrank a strong
 * cross-language semantic match.
 */
export function hybridRank(
  index: Bm25Index,
  query: string,
  queryVec: Float32Array,
  vectors: ReadonlyMap<string, Float32Array>,
  k = 6,
  filter?: (c: Chunk) => boolean,
): HybridHit[] {
  const bm25Hits = index.search(query, Math.max(20, k * 3), filter);
  const bm25ById = new Map<string, number>();
  let maxBm25 = 0;
  for (const h of bm25Hits) {
    bm25ById.set(h.chunk.id, h.score);
    if (h.score > maxBm25) maxBm25 = h.score;
  }

  const semById = new Map<string, number>();
  const semScored: { chunk: Chunk; sim: number }[] = [];
  let minSim = Infinity;
  let maxSim = -Infinity;
  for (const chunk of index.chunks) {
    if (filter && !filter(chunk)) continue;
    const vec = vectors.get(chunk.id);
    if (!vec) continue;
    const sim = cosineSim(queryVec, vec);
    semById.set(chunk.id, sim);
    semScored.push({ chunk, sim });
    if (sim < minSim) minSim = sim;
    if (sim > maxSim) maxSim = sim;
  }
  semScored.sort((a, b) => b.sim - a.sim);

  const candidateChunks = new Map<string, Chunk>();
  for (const h of bm25Hits) candidateChunks.set(h.chunk.id, h.chunk);
  for (const s of semScored.slice(0, Math.max(20, k * 3))) candidateChunks.set(s.chunk.id, s.chunk);

  const simSpan = maxSim - minSim;
  const out: HybridHit[] = [];
  for (const [id, chunk] of candidateChunks) {
    const bm25 = bm25ById.get(id) ?? 0;
    const hasSem = semById.has(id);
    const sim = semById.get(id) ?? 0;
    const cov = index.coverage(query, chunk);
    const bm25Norm = maxBm25 > 0 ? bm25 / maxBm25 : 0;
    const semNorm = !hasSem ? 0 : simSpan > 1e-6 ? (sim - minSim) / simSpan : Math.max(0, sim);
    const score = SEM_WEIGHT * semNorm + BM25_WEIGHT * cov * bm25Norm;
    out.push({
      chunk,
      score,
      bm25,
      semantic: sim,
      coverage: cov,
    });
  }

  out.sort((a, b) => b.score - a.score || b.semantic - a.semantic || b.bm25 - a.bm25);
  return out.slice(0, k);
}

/** Fast deterministic dual-32-bit FNV-1a hex hash for vector cache keys. */
export function textHash(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

export function embedCacheKey(modelId: string, text: string): string {
  return `emb:${modelId}:${textHash(text)}`;
}

export interface VectorCache {
  get(key: string): Promise<Float32Array | undefined>;
  set(key: string, vec: Float32Array): Promise<void>;
}

export interface IndexVectorsOptions {
  batchSize?: number;
  signal?: AbortSignal;
  onProgress?: (indexed: number, total: number) => void;
}

/**
 * Load cached chunk vectors and embed any missing chunks in batches.
 * Vectors are keyed by model id + chunk passage text hash so reloads skip recomputation.
 */
export async function indexChunkVectors(
  chunks: Chunk[],
  embedder: Embedder,
  cache: VectorCache,
  opts: IndexVectorsOptions = {},
): Promise<Map<string, Float32Array>> {
  const batchSize = Math.max(1, opts.batchSize ?? 8);
  const vectors = new Map<string, Float32Array>();
  const missing: { chunk: Chunk; text: string; key: string }[] = [];

  for (const chunk of chunks) {
    if (opts.signal?.aborted) return vectors;
    const text = passageText(chunk);
    const key = embedCacheKey(embedder.id, text);
    let cached: Float32Array | undefined;
    try {
      cached = await cache.get(key);
    } catch {
      cached = undefined;
    }
    if (cached && cached.length > 0) {
      vectors.set(chunk.id, cached instanceof Float32Array ? cached : new Float32Array(cached));
    } else {
      missing.push({ chunk, text, key });
    }
  }

  opts.onProgress?.(vectors.size, chunks.length);

  for (let i = 0; i < missing.length; i += batchSize) {
    if (opts.signal?.aborted) return vectors;
    const slice = missing.slice(i, i + batchSize);
    const embedded = await embedder.embed(
      slice.map((m) => m.text),
      'passage',
    );
    if (opts.signal?.aborted) return vectors;
    for (let j = 0; j < slice.length; j++) {
      const vec = embedded[j];
      if (!vec) continue;
      vectors.set(slice[j].chunk.id, vec);
      try {
        await cache.set(slice[j].key, vec);
      } catch {
        // Ignore storage quota errors; in-memory vectors remain usable for this session
      }
    }
    opts.onProgress?.(vectors.size, chunks.length);
  }

  return vectors;
}
