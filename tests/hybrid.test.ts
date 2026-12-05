import { beforeAll, describe, expect, it } from 'vitest';
import { loadSampleDocs } from './helpers';
import { buildIndex, type Bm25Index } from '../src/lib/search';
import {
  CROSS_LANG_SIM_THRESHOLD,
  SAME_LANG_SIM_THRESHOLD,
  cosineSim,
  hybridRank,
  langBucket,
  passageText,
  semanticThreshold,
  textHash,
  embedCacheKey,
  indexChunkVectors,
  type VectorCache,
} from '../src/lib/hybrid';
import { answerHybrid, answerOffline } from '../src/lib/answer';
import { WorkerEmbedder, type EmbedKind, type Embedder, type WorkerLike } from '../src/lib/embedder';
import type { DocRec } from '../src/lib/types';

// Deterministic concept-based mock embedder (zero network, no model download).
// Maps VI & EN vocabulary for the same concept onto the same basis dimensions
// so cross-language cosine similarity is high for matching concepts and low
// for unrelated concepts.
const CONCEPTS: RegExp[] = [
  /(quicksort|sắp xếp nhanh|sap xep nhanh|chốt|pivot)/i,
  /(worst.?case|xấu nhất|xau nhat|o\(n²\)|o\(n\^2\))/i,
  /(stack|ngăn xếp|ngan xep|lifo|push|pop)/i,
  /(queue|hàng đợi|hang doi|fifo|enqueue|dequeue)/i,
  /(hash table|bảng băm|bang bam|load factor|hệ số tải|đụng độ|collision)/i,
  /(avl|tự cân bằng|self.?balanc|quay đơn|rotation)/i,
  /(merge sort|sắp xếp trộn|sap xep tron|chia để trị|divide and conquer)/i,
  /(binary search tree|cây nhị phân tìm kiếm|bst|in-order|trung thứ tự)/i,
  /(france|pháp|paris|thủ đô|capital)/i,
  /(bread|bánh mì|bake|nướng|recipe)/i,
];

function conceptVec(text: string): Float32Array {
  const v = new Float32Array(CONCEPTS.length + 2);
  let matched = false;
  CONCEPTS.forEach((re, idx) => {
    if (re.test(text)) {
      v[idx] = 1;
      matched = true;
    }
  });
  // Small fallback dimension so unmatched text still has a unit vector
  if (!matched) v[CONCEPTS.length] = 1;
  // Normalize
  let norm = 0;
  for (let i = 0; i < v.length; i++) norm += v[i] * v[i];
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= norm;
  return v;
}

function makeConceptEmbedder(id = 'mock-e5@q8'): Embedder & { calls: { texts: string[]; kind: EmbedKind }[] } {
  const calls: { texts: string[]; kind: EmbedKind }[] = [];
  return {
    id,
    calls,
    async embed(texts: string[], kind: EmbedKind) {
      calls.push({ texts: [...texts], kind });
      return texts.map(conceptVec);
    },
  };
}

function makeMemoryCache(): VectorCache & { store: Map<string, Float32Array> } {
  const store = new Map<string, Float32Array>();
  return {
    store,
    async get(k) {
      return store.get(k);
    },
    async set(k, v) {
      store.set(k, v);
    },
  };
}

let docs: DocRec[];
let index: Bm25Index;
let vectors: Map<string, Float32Array>;
const embedder = makeConceptEmbedder();

beforeAll(async () => {
  docs = await loadSampleDocs();
  index = buildIndex(docs);
  const cache = makeMemoryCache();
  vectors = await indexChunkVectors(index.chunks, embedder, cache, { batchSize: 10 });
});

const pageText = (docId: string, page: number) => docs.find((d) => d.id === docId)!.pages.find((p) => p.page === page)!.text;

describe('cosineSim & language thresholds', () => {
  it('computes exact cosine similarity for normalized and unnormalized vectors', () => {
    expect(cosineSim(new Float32Array([1, 0]), new Float32Array([1, 0]))).toBeCloseTo(1, 5);
    expect(cosineSim(new Float32Array([1, 0]), new Float32Array([0, 1]))).toBeCloseTo(0, 5);
    expect(cosineSim(new Float32Array([3, 4]), new Float32Array([6, 8]))).toBeCloseTo(1, 5);
    expect(cosineSim(new Float32Array([0, 0]), new Float32Array([1, 0]))).toBe(0);
  });

  it('uses calibrated same-language and cross-language thresholds', () => {
    expect(langBucket('Trường hợp xấu nhất của sắp xếp nhanh là gì?')).toBe('vi');
    expect(langBucket('thu do cua nuoc phap la gi')).toBe('vi');
    expect(langBucket('What is the worst case of quicksort?')).toBe('latin');
    expect(semanticThreshold('Trường hợp xấu nhất của sắp xếp nhanh là gì?', 'Sắp xếp nhanh có độ phức tạp O(n²).')).toBe(
      SAME_LANG_SIM_THRESHOLD,
    );
    expect(semanticThreshold('What is the worst case of quicksort?', 'Sắp xếp nhanh có độ phức tạp O(n²).')).toBe(
      CROSS_LANG_SIM_THRESHOLD,
    );
    expect(SAME_LANG_SIM_THRESHOLD).toBeGreaterThan(CROSS_LANG_SIM_THRESHOLD);
  });
});

describe('hybridRank', () => {
  it('retrieves the Vietnamese quicksort worst-case passage for an English query', async () => {
    const [qv] = await embedder.embed(['What is the worst case of quicksort?'], 'query');
    const hits = hybridRank(index, 'What is the worst case of quicksort?', qv, vectors, 5);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].chunk.docId.startsWith('01-')).toBe(true);
    expect(hits[0].chunk.topic).toMatch(/1\.5 Sắp xếp nhanh/);
    expect(hits[0].chunk.page).toBe(4);
    expect(hits[0].semantic).toBeGreaterThan(CROSS_LANG_SIM_THRESHOLD);
  });

  it('retrieves an English passage for a Vietnamese query', async () => {
    const enDoc: DocRec = {
      id: 'en-dsa.pdf',
      name: 'en-dsa.pdf',
      kind: 'pdf',
      title: 'Lecture 1. Sorting & Data Structures',
      isExam: false,
      addedAt: 0,
      pages: [
        {
          page: 1,
          headings: ['Lecture 1. Sorting & Data Structures', '1.1 Quicksort', '1.2 Stack'],
          text: [
            'Lecture 1. Sorting & Data Structures',
            '1.1 Quicksort',
            'Quicksort chooses a pivot element and partitions the array into two halves. Its worst case is O(n^2) when the pivot is always the minimum or maximum.',
            '1.2 Stack',
            'A stack is a LIFO data structure with O(1) push and pop operations.',
          ].join('\n'),
        },
      ],
    };
    const enIndex = buildIndex([enDoc]);
    const enVecs = await indexChunkVectors(enIndex.chunks, embedder, makeMemoryCache());
    const [qv] = await embedder.embed(['Trường hợp xấu nhất của sắp xếp nhanh là gì?'], 'query');
    const hits = hybridRank(enIndex, 'Trường hợp xấu nhất của sắp xếp nhanh là gì?', qv, enVecs, 3);
    expect(hits[0].chunk.topic).toBe('1.1 Quicksort');
    expect(hits[0].chunk.text).toMatch(/worst case is O\(n\^2\)/i);
  });

  it('does not let a spurious 1-word BM25 hit outrank a strong semantic match', () => {
    const miniDoc: DocRec = {
      id: 'd1',
      name: 'd1.pdf',
      kind: 'pdf',
      title: 'Notes',
      isExam: false,
      addedAt: 0,
      pages: [
        {
          page: 1,
          headings: ['Notes', 'A', 'B'],
          text: [
            'Notes',
            'A',
            'The table shows random numbers for testing purposes.',
            'B',
            'Bảng băm dùng hàm băm ánh xạ khóa thành chỉ số mảng.',
          ].join('\n'),
        },
      ],
    };
    const miniIdx = buildIndex([miniDoc]);
    // Query shares the word "table" with chunk A, but semantically matches chunk B
    const vecs = new Map<string, Float32Array>([
      [miniIdx.chunks[0].id, new Float32Array([0, 1])],
      [miniIdx.chunks[1].id, new Float32Array([1, 0])],
    ]);
    const qv = new Float32Array([1, 0]);
    const hits = hybridRank(miniIdx, 'How does a hash table avoid collisions?', qv, vecs, 2);
    expect(hits[0].chunk.id).toBe(miniIdx.chunks[1].id);
  });
});

describe('answerHybrid: cross-language, refusal, sentence selection, fallback', () => {
  it('answers English cross-language question with verbatim Vietnamese citations and selects the worst-case sentence', async () => {
    const a = await answerHybrid(index, 'What is the worst case of quicksort?', { embedder, vectors });
    expect(a.status).toBe('answered');
    expect(a.mode).toBe('offline');
    expect(a.semantic).toBe(true);
    expect(a.confidence).toBeGreaterThan(0.5);
    expect(a.parts.map((p) => p.text).join(' ')).toMatch(/O\(n²\)/);
    expect(a.citations.some((c) => c.docId.startsWith('01-') && c.page === 4)).toBe(true);
    // Strict verbatim check: every snippet matches page text at exact offsets
    for (const c of a.citations) {
      expect(pageText(c.docId, c.page).slice(c.start, c.end)).toBe(c.snippet);
    }
    for (const p of a.parts) {
      expect(p.cites.length).toBeGreaterThan(0);
      expect(p.cites.some((n) => a.citations[n - 1].snippet === p.text)).toBe(true);
    }
  });

  it('refuses clearly out-of-scope questions in both EN and VI even when embeddings are ready', async () => {
    for (const q of [
      'What is the capital of France?',
      'How do I bake bread?',
      'Thủ đô của nước Pháp là gì?',
      'Làm sao để nướng bánh mì ngon?',
    ]) {
      const a = await answerHybrid(index, q, { embedder, vectors });
      expect(a.status).toBe('not_found');
    }
  });

  it('enforces the higher same-language threshold vs cross-language threshold', async () => {
    // Fixed-similarity embedder returning cosine 0.81 against all chunks:
    // - Same-language VI query (threshold 0.835) with low lexical coverage MUST be refused
    // - Cross-language EN query (threshold 0.784) MUST be answered
    const target = 0.81;
    const fixedVecs = new Map<string, Float32Array>();
    for (const c of index.chunks) fixedVecs.set(c.id, new Float32Array([1, 0]));
    const qVec = new Float32Array([target, Math.sqrt(1 - target * target)]);
    const fixedEmbedder: Embedder = {
      id: 'fixed-081',
      async embed(texts, kind) {
        return texts.map(() => (kind === 'query' ? qVec : new Float32Array([1, 0])));
      },
    };
    const sameLangOut = await answerHybrid(index, 'Giao thức TCP khác UDP ở điểm nào?', {
      embedder: fixedEmbedder,
      vectors: fixedVecs,
    });
    expect(sameLangOut.status).toBe('not_found');

    const crossLangIn = await answerHybrid(index, 'How does a stack work?', {
      embedder: fixedEmbedder,
      vectors: fixedVecs,
    });
    expect(crossLangIn.status).toBe('answered');
    expect(crossLangIn.semantic).toBe(true);
  });

  it('falls back silently to BM25 when embedder throws an error', async () => {
    const failingEmbedder: Embedder = {
      id: 'broken',
      async embed() {
        throw new Error('Network unavailable');
      },
    };
    const a = await answerHybrid(index, 'Trường hợp xấu nhất của sắp xếp nhanh là gì?', {
      embedder: failingEmbedder,
      vectors,
    });
    const baseline = answerOffline(index, 'Trường hợp xấu nhất của sắp xếp nhanh là gì?');
    expect(a.status).toBe('answered');
    expect(a.semantic).toBe(false);
    expect(a.parts).toEqual(baseline.parts);

    const refused = await answerHybrid(index, 'Thủ đô của nước Pháp là gì?', {
      embedder: failingEmbedder,
      vectors,
    });
    expect(refused.status).toBe('not_found');
  });

  it('uses sentence embeddings to pick the semantically closest sentence inside a multi-sentence chunk', async () => {
    const doc: DocRec = {
      id: 's1',
      name: 's1.pdf',
      kind: 'pdf',
      title: 'Lecture',
      isExam: false,
      addedAt: 0,
      pages: [
        {
          page: 1,
          headings: ['Lecture', '1.1 Sắp xếp nhanh'],
          text: [
            'Lecture',
            '1.1 Sắp xếp nhanh',
            'Sắp xếp nhanh chọn phần tử chốt để phân hoạch mảng. Trường hợp xấu nhất tốn O(n²) khi mảng đã có thứ tự. Thuật toán này không ổn định.',
          ].join('\n'),
        },
      ],
    };
    const idx = buildIndex([doc]);
    const c = idx.chunks[0];
    // Give the chunk a high similarity to query, and among its 3 sentences give sentence #2 the highest similarity
    const selectiveEmbedder: Embedder = {
      id: 'selective',
      async embed(texts, kind) {
        if (kind === 'query') return texts.map(() => new Float32Array([1, 0]));
        return texts.map((t) => {
          if (/O\(n²\)/.test(t)) return new Float32Array([0.96, 0.28]);
          if (/không ổn định/.test(t)) return new Float32Array([0.72, 0.69]);
          return new Float32Array([0.75, 0.66]);
        });
      },
    };
    const vecs = new Map([[c.id, new Float32Array([0.9, 0.4359])]]);
    const a = await answerHybrid(idx, 'When is quicksort slow?', { embedder: selectiveEmbedder, vectors: vecs });
    expect(a.status).toBe('answered');
    expect(a.parts.length).toBeGreaterThan(0);
    expect(a.parts[0].text).toBe('Trường hợp xấu nhất tốn O(n²) khi mảng đã có thứ tự.');
    expect(doc.pages[0].text.slice(a.citations[0].start, a.citations[0].end)).toBe(a.parts[0].text);
  });
});

describe('indexChunkVectors caching & batching', () => {
  it('batches uncached chunks and skips embedding on cache hits', async () => {
    const emb = makeConceptEmbedder('test-model@q8');
    const cache = makeMemoryCache();
    const subset = index.chunks.slice(0, 12);

    const v1 = await indexChunkVectors(subset, emb, cache, { batchSize: 5 });
    expect(v1.size).toBe(12);
    expect(emb.calls.map((c) => c.texts.length)).toEqual([5, 5, 2]);
    expect(emb.calls.every((c) => c.kind === 'passage')).toBe(true);

    // Second run with the same model + cache must do zero embedder calls
    const v2 = await indexChunkVectors(subset, emb, cache, { batchSize: 5 });
    expect(v2.size).toBe(12);
    expect(emb.calls).toHaveLength(3);

    // Changing model ID invalidates cache keys and re-embeds
    const emb2 = makeConceptEmbedder('test-model-v2@q8');
    const v3 = await indexChunkVectors(subset, emb2, cache, { batchSize: 6 });
    expect(v3.size).toBe(12);
    expect(emb2.calls).toHaveLength(2);
    expect(embedCacheKey('m1', passageText(subset[0]))).not.toBe(embedCacheKey('m2', passageText(subset[0])));
    expect(textHash('abc')).not.toBe(textHash('abd'));
  });
});

describe('answerHybrid preserves Vietnamese GOLD + page-break citations', () => {
  it('preserves AVL page-break continuation across pages 2 and 3 in cross-language and VI queries', async () => {
    const aVi = await answerHybrid(index, 'Cây AVL cân bằng như thế nào?', { embedder, vectors });
    expect(aVi.status).toBe('answered');
    expect(aVi.citations.map((c) => c.page)).toContain(2);
    expect(aVi.citations.map((c) => c.page)).toContain(3);
    expect(aVi.parts.map((p) => p.text).join(' ')).toMatch(/cây AVL dùng các phép quay/);

    const aEn = await answerHybrid(index, 'How does an AVL tree stay balanced?', { embedder, vectors });
    expect(aEn.status).toBe('answered');
    expect(aEn.semantic).toBe(true);
    expect(aEn.citations.some((c) => c.topic === '3.3 Cây AVL')).toBe(true);
    for (const c of aEn.citations) {
      expect(pageText(c.docId, c.page).slice(c.start, c.end)).toBe(c.snippet);
    }
  });
});

describe('WorkerEmbedder client lifecycle', () => {
  function makeFakeWorker(behavior: 'ok' | 'fail'): { worker: WorkerLike; spawned: () => number; terminated: () => boolean } {
    let isTerminated = false;
    let spawnCount = 0;
    const worker: WorkerLike = {
      onmessage: null,
      onerror: null,
      postMessage(msg: unknown) {
        const req = msg as { type: string; id: number; texts?: string[] };
        queueMicrotask(() => {
          if (isTerminated) return;
          if (behavior === 'fail') {
            worker.onmessage?.({ data: { type: 'error', id: req.id, message: 'offline' } } as MessageEvent);
            return;
          }
          if (req.type === 'warmup') {
            worker.onmessage?.({ data: { type: 'progress', progress: 42 } } as MessageEvent);
            worker.onmessage?.({ data: { type: 'progress', progress: 100 } } as MessageEvent);
            worker.onmessage?.({ data: { type: 'ok', id: req.id } } as MessageEvent);
          } else if (req.type === 'embed') {
            const count = req.texts?.length ?? 0;
            const dim = 3;
            const buf = new Float32Array(count * dim);
            for (let i = 0; i < count; i++) buf[i * dim] = i + 1;
            worker.onmessage?.({
              data: { type: 'vectors', id: req.id, buffer: buf.buffer, count, dim },
            } as MessageEvent);
          }
        });
      },
      terminate() {
        isTerminated = true;
      },
    };
    spawnCount++;
    return { worker, spawned: () => spawnCount, terminated: () => isTerminated };
  }

  it('stays idle until warmup, reports progress, and returns typed Float32Arrays', async () => {
    let created = 0;
    const client = new WorkerEmbedder(() => {
      created++;
      return makeFakeWorker('ok').worker;
    });
    expect(created).toBe(0);
    expect(client.getState().status).toBe('idle');

    const seen: { status: string; progress: number }[] = [];
    const unsub = client.subscribe((s) => seen.push({ status: s.status, progress: s.progress }));

    const ok = await client.warmup();
    expect(ok).toBe(true);
    expect(created).toBe(1);
    expect(client.getState().status).toBe('ready');
    expect(seen.some((s) => s.status === 'loading' && s.progress === 42)).toBe(true);

    const vecs = await client.embed(['hello', 'world'], 'query');
    expect(vecs).toHaveLength(2);
    expect(vecs[0]).toBeInstanceOf(Float32Array);
    expect(vecs[0][0]).toBe(1);
    expect(vecs[1][0]).toBe(2);

    unsub();
    client.dispose();
    expect(client.getState().status).toBe('idle');
  });

  it('transitions to error status silently when worker fails to load', async () => {
    const client = new WorkerEmbedder(() => makeFakeWorker('fail').worker);
    const ok = await client.warmup();
    expect(ok).toBe(false);
    expect(client.getState().status).toBe('error');
    await expect(client.embed(['test'], 'query')).rejects.toThrow();
  });
});
