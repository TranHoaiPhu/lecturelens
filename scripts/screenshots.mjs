// Drives the built app in headless Chrome and captures submission screenshots.
// Usage: npm run build && npx vite preview --port 4173 & node scripts/screenshots.mjs
// Optional compact multi-locale run: LANGS=ja,hi,es,zh-CN node scripts/screenshots.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE ?? 'http://localhost:4173/';
const OUT = process.env.OUT ?? 'submission/screenshots';
const EXTRA_LANGS = (process.env.LANGS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const COURSES = (process.env.COURSES ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome' });
const errors = [];

async function waitReady(page, lang, selector = 'main h1', timeout = 15000) {
  await page.waitForSelector(selector, { timeout });
  await page.waitForSelector(`.shell[data-lang="${lang}"]`, { timeout });
}

const COURSE_PROMPTS = {
  'dsa-vi': {
    lang: 'vi',
    ask: 'Trường hợp xấu nhất của sắp xếp nhanh là gì?',
    essay: 'Dùng chiến lược chia để trị, độ phức tạp O(n log n) trung bình, xấu nhất O(n²).',
  },
  'biology-en': {
    lang: 'en',
    ask: 'What does the mitochondrion do?',
    essay: 'Mitochondria generate ATP by oxidative phosphorylation during aerobic cellular respiration.',
  },
  'physics-en': {
    lang: 'en',
    ask: "What does Newton's third law state?",
    essay: 'Action and reaction forces have equal magnitude and opposite direction, tied to conservation of momentum.',
  },
  'economics-en': {
    lang: 'en',
    ask: 'What is market equilibrium?',
    essay: 'Market equilibrium occurs when quantity demanded equals quantity supplied and the market clears.',
  },
  'quimica-es': {
    lang: 'es',
    ask: '¿Qué es un isótopo?',
    essay: 'Los átomos de un mismo elemento tienen igual número atómico de protones y distinto número de neutrones.',
  },
};

async function session(name, viewport, lang) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${name} console: ${m.text()}`));
  const shot = (n, full = false) => page.screenshot({ path: `${OUT}/${name}-${n}.png`, fullPage: full });
  const view = async (v) => {
    await page.goto(`${BASE}?lang=${lang}&view=${v}`);
    await waitReady(page, lang);
    await page.waitForTimeout(500);
  };

  await page.goto(`${BASE}?lang=${lang}`);
  await waitReady(page, lang);
  await page.waitForTimeout(600);
  await shot('00-onboarding');

  await page.goto(`${BASE}?sample=1&lang=${lang}`);
  await waitReady(page, lang, '.rings-grid', 30000);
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

async function compactSession(name, viewport, lang) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${name} console: ${m.text()}`));
  const shot = (n, full = false) => page.screenshot({ path: `${OUT}/${name}-${n}.png`, fullPage: full });

  await page.goto(`${BASE}?sample=1&lang=${lang}`);
  await waitReady(page, lang, '.rings-grid', 30000);
  await page.waitForTimeout(600);
  await shot('01-home');

  await page.goto(`${BASE}?lang=${lang}&view=ask`);
  await waitReady(page, lang);
  await page.fill('.askbar input', lang === 'vi' ? 'Trường hợp xấu nhất của sắp xếp nhanh là gì?' : 'sắp xếp nhanh trường hợp xấu nhất');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.sources-grid');
  await page.waitForTimeout(400);
  await shot('03-ask');

  await page.goto(`${BASE}?lang=${lang}&view=exam`);
  await waitReady(page, lang);
  await page.click('.exam-controls .btn.primary');
  await page.waitForSelector('.q-prompt');
  await page.waitForTimeout(400);
  await shot('07-exam');

  await ctx.close();
}

async function themeSession(name, viewport, theme, lang = 'vi') {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${name} console: ${m.text()}`));
  const shot = (n, full = false) => page.screenshot({ path: `${OUT}/${name}-${n}.png`, fullPage: full });
  const view = async (v) => {
    await page.goto(`${BASE}?lang=${lang}&theme=${theme}&view=${v}`);
    await page.waitForSelector('main h1');
    await page.waitForTimeout(450);
  };

  await page.goto(`${BASE}?lang=${lang}&theme=${theme}`);
  await page.waitForSelector('main h1');
  await page.waitForTimeout(500);
  await shot('00-onboarding');

  await page.goto(`${BASE}?sample=1&lang=${lang}&theme=${theme}`);
  await page.waitForSelector('.rings-grid', { timeout: 30000 });
  await page.waitForTimeout(700);
  await shot('01-home');

  await view('ask');
  await page.fill('.askbar input', lang === 'vi' ? 'Trường hợp xấu nhất của sắp xếp nhanh là gì?' : 'sắp xếp nhanh trường hợp xấu nhất');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.sources-grid');
  await page.waitForTimeout(400);
  await shot('02-ask');

  await page.click('.cite >> nth=0');
  await page.waitForSelector('dialog[open] canvas');
  await page.waitForTimeout(900);
  await shot('03-source-page');
  await page.keyboard.press('Escape');

  await view('exam');
  await page.click('.exam-controls .btn.primary');
  await page.waitForSelector('.q-prompt');
  await page.waitForTimeout(250);
  for (const q of await page.$$('.q-prompt >> xpath=..')) {
    const opt = await q.$('label, .opt-tile, [role=radio]');
    if (opt) await opt.click().catch(() => {});
    const ta = await q.$('textarea');
    if (ta) await ta.fill('Dùng chiến lược chia để trị, độ phức tạp O(n log n) trung bình, xấu nhất O(n²).');
  }
  await page.click('.exam-foot .btn.primary');
  await page.waitForSelector('.exam-result-card');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(450);
  await shot('04-exam-graded');

  await view('map');
  await shot('05-progress');
  await shot('05b-progress-full', true);

  await view('settings');
  await shot('06-settings');

  await view('home');
  await page.click('.theme-trigger');
  await page.waitForSelector('.theme-popover');
  await page.waitForTimeout(250);
  await shot('07-popover');
  await ctx.close();
}

async function courseSession(courseId) {
  const cfg = COURSE_PROMPTS[courseId] ?? { lang: 'en', ask: 'What is this course about?', essay: 'Key concepts from the lecture.' };
  const lang = cfg.lang;

  // Desktop compact set: onboarding picker (first course only), home, materials, ask, source, exam, graded exam
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${courseId}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${courseId} console: ${m.text()}`));
  const shot = (n, full = false) => page.screenshot({ path: `${OUT}/course-${courseId}-${n}.png`, fullPage: full });
  const view = async (v) => {
    await page.goto(`${BASE}?lang=${lang}&view=${v}`);
    await page.waitForSelector('main h1');
    await page.waitForTimeout(500);
  };

  await page.goto(`${BASE}?lang=${lang}`);
  await page.waitForSelector('.course-grid');
  await page.waitForTimeout(500);
  await shot('00-onboarding-picker', true);

  await page.goto(`${BASE}?sample=${courseId}&lang=${lang}`);
  await page.waitForSelector('.rings-grid', { timeout: 30000 });
  await page.waitForTimeout(700);
  await shot('01-home');

  await view('materials');
  await shot('02-materials');

  await view('ask');
  await page.fill('.askbar input', cfg.ask);
  await page.keyboard.press('Enter');
  await page.waitForSelector('.sources-grid');
  await page.waitForTimeout(400);
  await shot('03-ask');
  await page.click('.cite >> nth=0');
  await page.waitForSelector('dialog[open] canvas');
  await page.waitForTimeout(900);
  await shot('04-source');
  await page.keyboard.press('Escape');

  await view('exam');
  await page.click('.exam-controls .btn.primary');
  await page.waitForSelector('.q-prompt');
  await page.waitForTimeout(300);
  await shot('05-exam');
  for (const q of await page.$$('.q-prompt >> xpath=..')) {
    const opt = await q.$('label, .opt-tile, [role=radio]');
    if (opt) await opt.click().catch(() => {});
    const ta = await q.$('textarea');
    if (ta) await ta.fill(cfg.essay);
  }
  await page.click('.exam-foot .btn.primary');
  await page.waitForSelector('.exam-result-card');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(500);
  await shot('06-exam-graded');

  await ctx.close();
}

const THEMES = (process.env.THEMES ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);


if (EXTRA_LANGS.length || THEMES.length || COURSES.length) {
  if (COURSES.length) {
  // Also capture 390px mobile onboarding picker & settings credits once for visual QA
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  const mpage = await mctx.newPage();
  mpage.on('pageerror', (e) => errors.push(`mobile: ${e.message}`));
  mpage.on('console', (m) => m.type() === 'error' && errors.push(`mobile console: ${m.text()}`));
  await mpage.goto(`${BASE}?lang=en`);
  await mpage.waitForSelector('.course-grid');
  await mpage.waitForTimeout(500);
  await mpage.screenshot({ path: `${OUT}/mobile-en-onboarding-picker.png`, fullPage: true });
  await mpage.goto(`${BASE}?lang=en&view=settings`);
  await mpage.waitForSelector('.credits-list');
  await mpage.waitForTimeout(500);
  await mpage.screenshot({ path: `${OUT}/mobile-en-settings-credits.png`, fullPage: true });
  await mctx.close();

  for (const id of COURSES) {
    await courseSession(id);
  }
  }

  for (const lang of EXTRA_LANGS) {
    await compactSession(`desktop-${lang}`, { width: 1440, height: 900 }, lang);
    await compactSession(`mobile-${lang}`, { width: 390, height: 844 }, lang);
  }
  for (const theme of THEMES) {
    await themeSession(`theme-${theme}`, { width: 1440, height: 900 }, theme, process.env.THEME_LANG ?? 'vi');
    if (theme === 'dark') {
      await themeSession('theme-dark-mobile', { width: 390, height: 844 }, 'dark', process.env.THEME_LANG ?? 'vi');
    }
  }
} else {
  await session('desktop-vi', { width: 1440, height: 900 }, 'vi');
  await session('desktop-en', { width: 1440, height: 900 }, 'en');
  await session('mobile-vi', { width: 390, height: 844 }, 'vi');
}

await browser.close();
if (errors.length) {
  console.error('ERRORS:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('ok');
