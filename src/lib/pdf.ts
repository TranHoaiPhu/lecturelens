// pdf.js text extraction. The pdfjs module is injected so the same code runs
// in the browser (with a worker) and in Node tests (legacy build).
import type { RawLine } from './structure';

interface TextItemLike {
  str: string;
  transform: number[];
  height: number;
  hasEOL?: boolean;
  fontName?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PdfDoc = any;

export async function extractPdfLines(doc: PdfDoc): Promise<RawLine[][]> {
  const pages: RawLine[][] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const lines: RawLine[] = [];
    let text = '';
    let size = 0;
    let lastY: number | null = null;
    const flush = () => {
      if (text.trim()) lines.push({ text, size });
      text = '';
      size = 0;
    };
    for (const it of tc.items as TextItemLike[]) {
      if (typeof it.str !== 'string') continue;
      const y = it.transform[5];
      const h = Math.abs(it.transform[3]) || it.height;
      if (lastY !== null && Math.abs(y - lastY) > Math.max(2, h * 0.5) && text) flush();
      if (it.str) {
        text += it.str;
        size = Math.max(size, h);
      }
      lastY = y;
      if (it.hasEOL) flush();
    }
    flush();
    pages.push(lines);
  }
  return pages;
}
