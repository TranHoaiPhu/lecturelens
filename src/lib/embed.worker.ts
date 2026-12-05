// Dedicated Web Worker for on-device multilingual embeddings via transformers.js v3.
// Loaded lazily in its own ES chunk only when the user has documents and semantic
// search is enabled. Documents never leave the device.
import { env, pipeline, type FeatureExtractionPipeline } from '@huggingface/transformers';

// Browser-only remote download from Hugging Face Hub, cached via the Cache API.
env.allowLocalModels = false;
env.useBrowserCache = true;

const MODEL_NAME = 'Xenova/multilingual-e5-small';
const DTYPE = 'q8' as const;

type EmbedKind = 'query' | 'passage';

type WorkerReq =
  | { type: 'warmup'; id: number }
  | { type: 'embed'; id: number; texts: string[]; kind: EmbedKind };

interface WorkerScope {
  onmessage: ((ev: MessageEvent<WorkerReq>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
}

const workerSelf = self as unknown as WorkerScope;

let extractorPromise: Promise<FeatureExtractionPipeline> | null = null;
const fileProgress = new Map<string, { loaded: number; total: number }>();
let lastPct = -1;

function emitProgress(ev: { status?: string; file?: string; loaded?: number; total?: number; progress?: number }) {
  if (ev.file) {
    const prev = fileProgress.get(ev.file) ?? { loaded: 0, total: 0 };
    if (typeof ev.total === 'number' && ev.total > 0) prev.total = ev.total;
    if (typeof ev.loaded === 'number' && ev.loaded >= 0) prev.loaded = ev.loaded;
    else if (ev.status === 'done' && prev.total > 0) prev.loaded = prev.total;
    fileProgress.set(ev.file, prev);
  }
  // Weight tokenizer/config files as 0..15% and the large ONNX model weights as 15..95%
  // so small JSON files finishing early do not prematurely pin the bar at 99%.
  let auxLoaded = 0;
  let auxTotal = 0;
  let onnxLoaded = 0;
  let onnxTotal = 0;
  for (const [name, f] of fileProgress.entries()) {
    if (f.total <= 0) continue;
    const clamped = Math.min(f.loaded, f.total);
    if (/\.onnx/i.test(name)) {
      onnxLoaded += clamped;
      onnxTotal += f.total;
    } else {
      auxLoaded += clamped;
      auxTotal += f.total;
    }
  }
  const auxFrac = auxTotal > 0 ? auxLoaded / auxTotal : 0;
  const onnxFrac = onnxTotal > 0 ? onnxLoaded / onnxTotal : 0;
  let pct = Math.floor(auxFrac * 15 + onnxFrac * 80);
  pct = Math.max(0, Math.min(95, pct));
  if (pct > lastPct) {
    lastPct = pct;
    workerSelf.postMessage({ type: 'progress', progress: pct });
  }
}

async function getExtractor(): Promise<FeatureExtractionPipeline> {
  if (!extractorPromise) {
    const createPipeline = pipeline as unknown as (
      task: 'feature-extraction',
      model: string,
      opts: { dtype: typeof DTYPE; progress_callback: typeof emitProgress },
    ) => Promise<FeatureExtractionPipeline>;
    extractorPromise = createPipeline('feature-extraction', MODEL_NAME, {
      dtype: DTYPE,
      progress_callback: emitProgress,
    }).catch((err) => {
      extractorPromise = null;
      throw err;
    });
  }
  return extractorPromise;
}

workerSelf.onmessage = async (ev: MessageEvent<WorkerReq>) => {
  const msg = ev.data;
  try {
    const extractor = await getExtractor();
    if (msg.type === 'warmup') {
      workerSelf.postMessage({ type: 'progress', progress: 100 });
      workerSelf.postMessage({ type: 'ok', id: msg.id });
      return;
    }
    if (msg.type === 'embed') {
      if (!msg.texts.length) {
        const empty = new Float32Array(0);
        workerSelf.postMessage({ type: 'vectors', id: msg.id, buffer: empty.buffer, count: 0, dim: 0 }, [empty.buffer]);
        return;
      }
      const prefix = msg.kind === 'query' ? 'query: ' : 'passage: ';
      const inputs = msg.texts.map((t) => prefix + t);
      const tensor = await extractor(inputs, { pooling: 'mean', normalize: true });
      const dim = tensor.dims[tensor.dims.length - 1] ?? 0;
      const count = msg.texts.length;
      const raw = tensor.data as Float32Array;
      const out = new Float32Array(count * dim);
      out.set(raw.subarray(0, count * dim));
      workerSelf.postMessage({ type: 'vectors', id: msg.id, buffer: out.buffer, count, dim }, [out.buffer]);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    workerSelf.postMessage({ type: 'error', id: msg.id, message });
  }
};
