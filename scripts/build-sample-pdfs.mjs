// Renders the bundled Vietnamese sample course (Markdown) into real PDFs with
// page numbers, so the demo exercises the same pdf.js pipeline as user uploads.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { marked } from 'marked';
import { chromium } from 'playwright-core';

const root = resolve(import.meta.dirname, '..');
const srcDir = join(root, 'sample-course/src');
const outDir = join(root, 'public/sample');
const font = (w) =>
  'file://' + join(root, `node_modules/@fontsource/source-serif-4/files/source-serif-4-vietnamese-${w}-normal.woff2`);
const fontLatin = (w) =>
  'file://' + join(root, `node_modules/@fontsource/source-serif-4/files/source-serif-4-latin-${w}-normal.woff2`);

const css = `
@font-face{font-family:S;src:url(${fontLatin(400)});font-weight:400}
@font-face{font-family:S;src:url(${font(400)});font-weight:400;unicode-range:U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB}
@font-face{font-family:S;src:url(${fontLatin(700)});font-weight:700}
@font-face{font-family:S;src:url(${font(700)});font-weight:700;unicode-range:U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB}
body{font-family:S,serif;font-size:14pt;line-height:1.55;color:#1b1f23}
h1{font-size:24pt;line-height:1.2;margin:0 0 10pt}
h2{font-size:18pt;margin:22pt 0 6pt;break-after:avoid}
p{margin:0 0 9pt;text-align:left}
`;

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const page = await browser.newPage();
const manifest = [];
for (const f of readdirSync(srcDir).filter((x) => x.endsWith('.md')).sort()) {
  const md = readFileSync(join(srcDir, f), 'utf8');
  const title = md.split('\n')[0].replace(/^#\s*/, '');
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>${css}</style>${marked.parse(md)}`);
  await page.evaluate(() => document.fonts.ready);
  const pdf = f.replace(/\.md$/, '.pdf');
  writeFileSync(
    join(outDir, pdf),
    await page.pdf({
      format: 'A5',
      landscape: true,
      margin: { top: '16mm', bottom: '16mm', left: '18mm', right: '18mm' },
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate:
        '<div style="font-size:8pt;width:100%;text-align:right;padding-right:18mm;color:#666">Trang <span class="pageNumber"></span></div>',
    }),
  );
  manifest.push({ file: pdf, title });
  console.log('wrote', pdf);
}
writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
await browser.close();
