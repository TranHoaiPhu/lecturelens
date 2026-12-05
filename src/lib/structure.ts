// Turns raw text lines (from pdf.js or plain text) into page records with
// headings detected, and strips running headers/footers like "Trang 3".
import { nfc } from './text';
import type { PageRec } from './types';

export interface RawLine {
  text: string;
  size: number; // glyph height in PDF units; 0 for unknown
  bold?: boolean;
}

const FOOTER_RE = /^(trang|page|página|pagina|slide)?\s*\d{1,4}(\s*(\/|of|de|trên)\s*\d{1,4})?$/i;

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const a = xs.slice().sort((x, y) => x - y);
  return a[Math.floor(a.length / 2)];
}

/** Headings are lines noticeably larger than the dominant body size. */
export function structurePages(rawPages: RawLine[][]): PageRec[] {
  const sizes: number[] = [];
  for (const p of rawPages) for (const l of p) if (l.size > 0) for (let i = 0; i < l.text.length; i++) sizes.push(l.size);
  const body = median(sizes);
  return rawPages.map((lines, i) => {
    const kept = lines
      .map((l) => ({ ...l, text: nfc(l.text).replace(/\s+/g, ' ').trim() }))
      .filter((l) => l.text && !FOOTER_RE.test(l.text));
    const headings: string[] = [];
    const paras: string[] = [];
    let cur = '';
    for (const l of kept) {
      const isHeading = body > 0 && l.size >= body * 1.18 && l.text.length < 140;
      if (isHeading) {
        if (cur) paras.push(cur);
        cur = '';
        // a heading wrapped over two lines arrives as consecutive heading lines
        if (paras.length && headings.length && paras[paras.length - 1] === headings[headings.length - 1]) {
          const joined = headings.pop() + ' ' + l.text;
          paras[paras.length - 1] = joined;
          headings.push(joined);
        } else {
          headings.push(l.text);
          paras.push(l.text);
        }
      } else {
        cur = cur ? cur + ' ' + l.text : l.text;
        // a line ending a sentence that is much shorter than its neighbours is
        // a paragraph end; we keep it simple: break on sentence-final punctuation
        if (/[.!?:]$/.test(l.text) && l.text.length < 60) {
          paras.push(cur);
          cur = '';
        }
      }
    }
    if (cur) paras.push(cur);
    return { page: i + 1, text: paras.join('\n'), headings };
  });
}

/** Markdown / plain text: "#" lines are headings; pages split on form feed or "---". */
export function structureText(src: string): PageRec[] {
  const chunks = nfc(src).replace(/\r/g, '').split(/\f|\n-{3,}\n/);
  return chunks
    .map((c, i) => {
      const headings: string[] = [];
      const paras: string[] = [];
      for (const block of c.split(/\n\s*\n/)) {
        const lines = block.split('\n').map((x) => x.trim()).filter(Boolean);
        let cur = '';
        for (const ln of lines) {
          const h = /^#{1,6}\s+(.*)$/.exec(ln);
          if (h) {
            if (cur) paras.push(cur);
            cur = '';
            headings.push(h[1].trim());
            paras.push(h[1].trim());
          } else cur = cur ? cur + ' ' + ln : ln;
        }
        if (cur) paras.push(cur);
      }
      return { page: i + 1, text: paras.join('\n'), headings };
    })
    .filter((p) => p.text.trim());
}
