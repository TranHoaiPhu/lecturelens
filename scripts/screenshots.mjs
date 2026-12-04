// Drives the built app in headless Chrome and captures submission screenshots.
// Usage: npm run build && npx vite preview --port 4173 & node scripts/screenshots.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE ?? 'http://localhost:4173/';
const OUT = process.env.OUT ?? 'submission/screenshots';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome' });
const errors = [];

async function session(name, viewport, lang) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${name} console: ${m.text()}`));
  await page.goto(`${BASE}?sample=1&lang=${lang}`);
  await page.waitForSelector('.doc', { timeout: 30000 });
  await page.waitForFunction(() => document.querySelectorAll('.doc').length >= 4);
  await page.waitForTimeout(400);
  const shot = (n) => page.screenshot({ path: `${OUT}/${name}-${n}.png`, fullPage: false });
  const nav = async (i) => {
    if (viewport.width < 900) await page.click('.menu-btn');
    await page.click(`.nav-item >> nth=${i}`);
    await page.waitForTimeout(250);
  };
  await shot('01-library');

  await nav(1);
  await page.fill('.askbar input', lang === 'vi' ? 'Trường hợp xấu nhất của sắp xếp nhanh là gì?' : 'sắp xếp nhanh trường hợp xấu nhất');
  await page.click('.askbar button');
  await page.waitForSelector('.answer');
  await shot('02-ask');
  await page.click('.answer .cite >> nth=0');
  await page.waitForSelector('.drawer canvas');
  await page.waitForTimeout(900);
  await shot('03-source-page');
  await page.keyboard.press('Escape');
  await page.fill('.askbar input', lang === 'vi' ? 'Thủ đô của nước Pháp là gì?' : 'What is the capital of France?');
  await page.click('.askbar button');
  await page.waitForTimeout(300);
  await shot('04-ask-refuses');

  await nav(2);
  await page.click('.exam-config .btn.primary');
  await page.waitForSelector('.paper');
  await shot('05-exam');
  // answer: first option of each MCQ, "True" for T/F, a short essay
  const qs = await page.$$('.q');
  for (const q of qs) {
    const opt = await q.$('.opt');
    if (opt) await opt.click();
    const ta = await q.$('textarea');
    if (ta) await ta.fill('Dùng chiến lược chia để trị, độ phức tạp O(n log n) trung bình, xấu nhất O(n²).');
  }
  await page.click('.paper-foot .btn.primary');
  await page.waitForSelector('.score');
  await page.waitForTimeout(300);
  await shot('06-exam-graded');
  await page.screenshot({ path: `${OUT}/${name}-06b-exam-graded-full.png`, fullPage: true });

  await nav(3);
  await shot('07-topic-map');

  await nav(4);
  await page.click('.view .row .btn');
  await page.waitForTimeout(200);
  await page.click('.card .btn.primary');
  await page.waitForTimeout(200);
  await shot('08-review');

  await nav(5);
  await page.click('.radio-card >> nth=1');
  await shot('09-settings');
  await ctx.close();
}

await session('desktop-vi', { width: 1440, height: 900 }, 'vi');
await session('desktop-en', { width: 1440, height: 900 }, 'en');
await session('mobile-vi', { width: 390, height: 844 }, 'vi');
await browser.close();
if (errors.length) {
  console.error('ERRORS:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('ok');
