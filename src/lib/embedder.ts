// Typed Web Worker client + IndexedDB vector cache for on-device embeddings.
// Heavy ML code (transformers.js + ONNX runtime) lives strictly inside embed.worker.ts
// so the main bundle stays fast and small.
import { get, set } from 'idb-keyval';
import type { VectorCache } from './hybrid';

export type EmbedKind = 'query' | 'passage';

export interface Embedder {
  readonly id: string;
  embed(texts: string[], kind: EmbedKind): Promise<Float32Array[]>;
}

export type EmbedStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface EmbedState {
  status: EmbedStatus;
  progress: number; // 0..100
  indexed: number;
  total: number;
  error?: string;
}

export const EMBED_MODEL_NAME = 'Xenova/multilingual-e5-small';
export const EMBED_MODEL_DTYPE = 'q8';
export const EMBED_MODEL_ID = `${EMBED_MODEL_NAME}@${EMBED_MODEL_DTYPE}`;

export interface WorkerLike {
  onmessage: ((ev: MessageEvent) => void) | null;
  onerror: ((ev: ErrorEvent) => void) | null;
  postMessage(message: unknown): void;
  terminate(): void;
}

type WorkerRes =
  | { type: 'progress'; progress: number }
  | { type: 'ok'; id: number }
  | { type: 'vectors'; id: number; buffer: ArrayBuffer; count: number; dim: number }
  | { type: 'error'; id: number; message: string };

interface PendingReq {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
}

function defaultWorkerFactory(): WorkerLike {
  if (typeof Worker === 'undefined') {
    throw new Error('Web Workers unavailable');
  }
  return new Worker(new URL('./embed.worker.ts', import.meta.url), { type: 'module' });
}

export class WorkerEmbedder implements Embedder {
  readonly id = EMBED_MODEL_ID;
  private worker: WorkerLike | null = null;
  private factory: () => WorkerLike;
  private nextId = 1;
  private pending = new Map<number, PendingReq>();
  private warmupPromise: Promise<boolean> | null = null;
  private listeners = new Set<(state: EmbedState) => void>();
  private state: EmbedState = { status: 'idle', progress: 0, indexed: 0, total: 0 };

  constructor(factory: () => WorkerLike = defaultWorkerFactory) {
    this.factory = factory;
  }

  getState(): EmbedState {
    return this.state;
  }

  subscribe(fn: (state: EmbedState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private setState(patch: Partial<EmbedState>) {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn(this.state);
  }

  setIndexProgress(indexed: number, total: number) {
    this.setState({ indexed, total });
  }

  private failAll(message: string) {
    for (const req of this.pending.values()) req.reject(new Error(message));
    this.pending.clear();
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // ignore
      }
      this.worker = null;
    }
    this.warmupPromise = null;
    this.setState({ status: 'error', error: message });
  }

  private ensureWorker(): WorkerLike {
    if (this.worker) return this.worker;
    const w = this.factory();
    w.onmessage = (ev: MessageEvent) => {
      const msg = ev.data as WorkerRes;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'progress') {
        if (this.state.status === 'loading') {
          this.setState({ progress: Math.max(this.state.progress, Math.min(100, msg.progress)) });
        }
        return;
      }
      const req = this.pending.get(msg.id);
      if (!req) return;
      this.pending.delete(msg.id);
      if (msg.type === 'error') {
        req.reject(new Error(msg.message));
      } else if (msg.type === 'ok') {
        req.resolve(true);
      } else if (msg.type === 'vectors') {
        const flat = new Float32Array(msg.buffer);
        const out: Float32Array[] = [];
        for (let i = 0; i < msg.count; i++) {
          out.push(flat.slice(i * msg.dim, (i + 1) * msg.dim));
        }
        req.resolve(out);
      }
    };
    w.onerror = (ev: ErrorEvent) => {
      this.failAll(ev?.message || 'Embedding worker error');
    };
    this.worker = w;
    return w;
  }

  private send<T>(payload: Record<string, unknown>): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      try {
        const w = this.ensureWorker();
        this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
        w.postMessage({ ...payload, id });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        reject(new Error(message));
      }
    });
  }

  /** Lazily spawn the worker and load the quantized model. Never rejects; returns false on failure. */
  warmup(): Promise<boolean> {
    if (this.state.status === 'ready') return Promise.resolve(true);
    if (this.state.status === 'error') return Promise.resolve(false);
    if (this.warmupPromise) return this.warmupPromise;

    this.setState({ status: 'loading', progress: 0, error: undefined });
    this.warmupPromise = this.send<boolean>({ type: 'warmup' })
      .then(() => {
        if (this.state.status === 'loading') {
          this.setState({ status: 'ready', progress: 100 });
        }
        return this.state.status === 'ready';
      })
      .catch((err) => {
        const message = err instanceof Error ? err.message : String(err);
        this.failAll(message);
        return false;
      });
    return this.warmupPromise;
  }

  async embed(texts: string[], kind: EmbedKind): Promise<Float32Array[]> {
    if (!texts.length) return [];
    if (this.state.status === 'error') {
      throw new Error(this.state.error ?? 'Embedder unavailable');
    }
    if (this.state.status !== 'ready') {
      const ok = await this.warmup();
      if (!ok) throw new Error(this.state.error ?? 'Embedder failed to load');
    }
    return this.send<Float32Array[]>({ type: 'embed', texts, kind });
  }

  dispose() {
    for (const req of this.pending.values()) req.reject(new Error('Embedder disposed'));
    this.pending.clear();
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // ignore
      }
      this.worker = null;
    }
    this.warmupPromise = null;
    this.setState({ status: 'idle', progress: 0, indexed: 0, total: 0, error: undefined });
  }
}

/** IndexedDB vector cache backed by idb-keyval. */
export function createIdbVectorCache(): VectorCache {
  return {
    async get(key: string) {
      const val = await get(key);
      if (val instanceof Float32Array) return val;
      if (ArrayBuffer.isView(val)) return new Float32Array(val.buffer, val.byteOffset, val.byteLength / 4);
      if (Array.isArray(val)) return new Float32Array(val);
      return undefined;
    },
    async set(key: string, vec: Float32Array) {
      await set(key, vec);
    },
  };
}
