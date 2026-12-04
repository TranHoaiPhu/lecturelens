// Browser-side ingestion: PDF via pdf.js (worker), Markdown/TXT, photos via the
// optional LLM provider's OCR. Nothing is uploaded anywhere in offline mode.
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { extractPdfLines } from './lib/pdf';
import { structurePages, structureText } from './lib/structure';
import { looksLikeExam } from './lib/style';
import type { DocRec } from './lib/types';
import type { LlmProvider } from './lib/llm';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export function docId(name: string) {
  return `${name}-${Math.random().toString(36).slice(2, 8)}`;
}

function finish(id: string, name: string, kind: DocRec['kind'], pages: DocRec['pages']): DocRec {
  const title = pages[0]?.headings[0] ?? name.replace(/\.[^.]+$/, '');
  const text = pages.map((p) => p.text).join('\n');
  return { id, name, kind, title, pages, isExam: looksLikeExam(name, text), addedAt: Date.now() };
}

export async function ingestPdf(name: string, bytes: ArrayBuffer, id = docId(name)): Promise<DocRec> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes.slice(0)) }).promise;
  const pages = structurePages(await extractPdfLines(doc));
  return finish(id, name, 'pdf', pages);
}

export function ingestText(name: string, text: string, id = docId(name)): DocRec {
  return finish(id, name, 'text', structureText(text));
}

export async function ingestImage(name: string, file: Blob, llm: LlmProvider): Promise<DocRec> {
  if (!llm.ocrImage) throw new Error('no-ocr');
  const b64 = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = rej;
    r.readAsDataURL(file);
  });
  const text = await llm.ocrImage(b64, file.type || 'image/jpeg');
  const d = finish(docId(name), name, 'image', structureText(text));
  return d;
}

export async function renderPdfPage(bytes: ArrayBuffer, page: number, canvas: HTMLCanvasElement, width: number) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes.slice(0)) }).promise;
  const p = await doc.getPage(page);
  const vp1 = p.getViewport({ scale: 1 });
  const scale = (width / vp1.width) * (window.devicePixelRatio || 1);
  const vp = p.getViewport({ scale });
  canvas.width = vp.width;
  canvas.height = vp.height;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${(vp.height / scale) * (width / vp1.width)}px`;
  await p.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport: vp }).promise;
}
