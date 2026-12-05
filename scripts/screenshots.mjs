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
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${name} console: ${m.text()}`));
  const shot = (n, full = false) => page.screenshot({ path: `${OUT}/${name}-${n}.png`, fullPage: full });
  const view = async (v) => {
    await page.goto(`${BASE}?lang=${lang}&view=${v}`);
    await page.waitForSelector('main h1');
    await page.waitForTimeout(500);
  };

  await page.goto(`${BASE}?lang=${lang}`);
  await page.waitForSelector('main h1');
  await page.waitForTimeout(600);
  await shot('00-onboarding');

  await page.goto(`${BASE}?sample=1&lang=${lang}`);
  await page.waitForSelector('.rings-grid', { timeout: 30000 });
  await page.waitForTimeout(800);
  await shot('01-home');

  await view('materials');
  await shot('02-materials');

  await view('ask');
  await page.fill('.askbar input', lang === 'vi' ? 'Trường hợp xấu nhất của sắp xếp nhanh là gì?' : 'sắp xếp nhanh trường hợp xấu nhất');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.sources-grid');
  await page.waitForTimeout(400);
  await shot('03-ask');
  await page.click('.cite >> nth=0');
  await page.waitForSelector('dialog[open] canvas');
  await page.waitForTimeout(1000);
  await shot('04-source-page');
  await page.keyboard.press('Escape');
  await page.fill('.askbar input', lang === 'vi' ? 'Thủ đô của nước Pháp là gì?' : 'What is the capital of France?');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  await shot('05-ask-refuses');

  await view('exam');
  await shot('06-practice-setup');
  await page.click('.exam-controls .btn.primary');
  await page.waitForSelector('.q-prompt');
  await page.waitForTimeout(300);
  await shot('07-exam');
  for (const q of await page.$$('.q-prompt >> xpath=..')) {
    const opt = await q.$('label, .opt-tile, [role=radio]');
    if (opt) await opt.click().catch(() => {});
    const ta = await q.$('textarea');
    if (ta) await ta.fill('Dùng chiến lược chia để trị, độ phức tạp O(n log n) trung bình, xấu nhất O(n²).');
  }
  await page.click('.exam-foot .btn.primary');
  await page.waitForSelector('.exam-result-card');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(500);
  await shot('08-exam-graded');
  await shot('08b-exam-graded-full', true);

  await view('map');
  await shot('09-progress');
  await shot('09b-progress-full', true);

  await view('review');
  await page.waitForTimeout(300);
  await shot('10-review');
  const reveal = page.locator('.flip-scene .btn.primary').first();
  if (await reveal.count()) {
    await reveal.click();
    await page.waitForTimeout(500);
    await shot('11-review-answer');
  }

  await view('home');
  await page.waitForTimeout(500);
  await shot('12-home-after-practice');

  await view('settings');
  await shot('13-settings');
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
