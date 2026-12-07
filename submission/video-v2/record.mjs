// Records a scripted screen capture of the LIVE LectureLens demo with playwright-core + Chrome.
// Usage: node record.mjs warm   (once: caches the on-device model in the profile, then clears app data)
//        node record.mjs record (records; writes raw/*.webm and marks.json; needs audio/*.words.json from tts.py)
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';

const MODE = process.argv[2] ?? 'record';
const BASE = process.env.BASE ?? 'https://tranhoaiphu.github.io/lecturelens/';
const PROFILE = process.env.PROFILE ?? '/workspace/lecturelens-agy/video2/profile';
const CHROME = '/usr/bin/google-chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CURSOR = `
(() => {
  const css = document.createElement('style');
  css.textContent = \`
  #__cur{position:fixed;left:0;top:0;width:26px;height:26px;z-index:2147483647;pointer-events:none;transform:translate(-100px,-100px);filter:drop-shadow(0 2px 3px rgba(0,0,0,.35));transition:none}
  #__rip{position:fixed;z-index:2147483646;pointer-events:none;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;border:3px solid rgba(255,120,40,.95);background:rgba(255,160,60,.28);animation:__rip .55s ease-out forwards}
  @keyframes __rip{to{transform:scale(3.2);opacity:0}}
  .__pulse{outline:3px solid rgba(255,120,40,.9)!important;outline-offset:3px;border-radius:10px;animation:__pul 1s ease-in-out infinite}
  @keyframes __pul{50%{outline-color:rgba(255,120,40,.2)}}
  #__title,#__end{position:fixed;inset:0;z-index:2147483645;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;text-align:center;font-family:'Be Vietnam Pro','Inter','Noto Sans',system-ui,sans-serif;color:#0f2b24;background:radial-gradient(1200px 700px at 30% 20%,#e3f1ea,#f6f1e6 60%,#efe6d4);transition:opacity .7s}
  #__title h1,#__end h1{margin:0;font-size:84px;letter-spacing:-2px;font-weight:700}
  #__title h1 b,#__end h1 b{color:#1d6b54}
  #__title p,#__end p{margin:0;font-size:30px;color:#35544b;max-width:980px;line-height:1.35}
  #__title small,#__end small{font-size:22px;color:#5d756d;letter-spacing:.4px}
  #__end .url{font-size:30px;font-weight:600;color:#14493a;background:#fff;border:2px solid #cfe3da;border-radius:14px;padding:12px 26px}
  \`;
  const mk = () => {
    if (document.getElementById('__cur')) return;
    document.head.appendChild(css);
    const c = document.createElement('div'); c.id = '__cur';
    c.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M3 2l7.5 19 2.7-7.8L21 10.5z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.body.appendChild(c);
    addEventListener('mousemove', (e) => { c.style.transform = 'translate(' + (e.clientX - 3) + 'px,' + (e.clientY - 2) + 'px)'; }, true);
    addEventListener('mousedown', (e) => { const r = document.createElement('div'); r.id = '__rip'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'; document.body.appendChild(r); setTimeout(() => r.remove(), 600); }, true);
    if (window.__showTitle) {
      const t = document.createElement('div'); t.id = '__title';
      t.innerHTML = '<h1>Lecture<b>Lens</b></h1><p>Study from your own lecture PDFs.<br>Every answer cited. Private. No key needed.</p><small>Phú · UIT student · first hackathon · solo build</small>';
      document.body.appendChild(t);
    }
  };
  const obs = new MutationObserver(() => { if (document.body && document.head) { mk(); obs.disconnect(); } });
  obs.observe(document, { childList: true, subtree: true });
})();`;

async function launch(video) {
  const opts = {
    executablePath: CHROME, headless: true,
    viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5,
    args: ['--hide-scrollbars'],
  };
  return chromium.launchPersistentContext(PROFILE, opts);
}

async function ready(p, timeout = 300000) {
  await p.waitForFunction(() => /AI model ready/.test(document.body.innerText), null, { timeout });
}

if (MODE === 'warm') {
  const ctx = await launch(false);
  const p = ctx.pages()[0] ?? (await ctx.newPage());
  const t0 = Date.now();
  await p.goto(BASE + '?sample=1&lang=en');
  await ready(p);
  console.log('model ready after', Math.round((Date.now() - t0) / 1000), 's');
  await p.evaluate(async () => {
    localStorage.clear(); sessionStorage.clear();
    for (const d of (await indexedDB.databases?.()) ?? []) if (d.name) indexedDB.deleteDatabase(d.name);
  });
  await sleep(1500);
  await ctx.close();
  process.exit(0);
}

// ---------------- record ----------------
rmSync('frames', { recursive: true, force: true }); mkdirSync('frames');
const scenes = JSON.parse(readFileSync('narration.json', 'utf8'));
const dur = {}, words = {};
for (const s of scenes) {
  words[s.id] = JSON.parse(readFileSync(`audio/${s.id}.words.json`, 'utf8'));
  const out = JSON.parse(readFileSync(`audio/${s.id}.meta.json`, 'utf8'));
  dur[s.id] = out.duration;
}
const AUDIO_LEAD = 0.35;
const errors = [];
const ctx = await launch(true);
await ctx.addInitScript(`window.__showTitle = ${MODE === 'record' ? 'true' : 'false'};`);
await ctx.addInitScript(CURSOR);
const p = ctx.pages()[0] ?? (await ctx.newPage());
p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
p.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()));
// Native 1080p capture: Chrome renders 1280x720 CSS px at devicePixelRatio 1.5 and CDP screencast delivers 1920x1080 frames
// (Playwright's recordVideo is capped at the CSS viewport size, which would be blurry when upscaled).
const cdp = await ctx.newCDPSession(p);
const frames = [];
cdp.on('Page.screencastFrame', (f) => {
  const name = `frames/${String(frames.length).padStart(6, '0')}.jpg`;
  writeFileSync(name, Buffer.from(f.data, 'base64'));
  frames.push({ f: name, ts: f.metadata.timestamp });
  cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
const T0 = Date.now();
const now = () => (Date.now() - T0) / 1000;

// cursor helpers
let cx = 640, cy = 360;
async function glide(x, y, ms = 650) {
  const n = Math.max(8, Math.round(ms / 16));
  const sx = cx, sy = cy;
  for (let i = 1; i <= n; i++) {
    const k = i / n, e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    await p.mouse.move(sx + (x - sx) * e, sy + (y - sy) * e);
    await sleep(ms / n);
  }
  cx = x; cy = y;
}
async function center(loc) {
  const el = loc.first();
  await el.scrollIntoViewIfNeeded().catch(() => {});
  const b = await el.boundingBox();
  if (!b) throw new Error('no box for ' + loc);
  return [b.x + b.width / 2, b.y + Math.min(b.height / 2, 40)];
}
async function moveTo(loc, ms) { const [x, y] = await center(loc); await glide(x, y, ms); }
async function click(loc, ms = 650) { await moveTo(loc, ms); await sleep(180); await p.mouse.down(); await sleep(70); await p.mouse.up(); await sleep(250); }
async function fclick(loc, ms = 350) { await moveTo(loc, ms); await sleep(60); await p.mouse.down(); await sleep(50); await p.mouse.up(); await sleep(100); }
async function type(loc, text, delay = 55) {
  await click(loc, 500);
  await p.evaluate(() => document.querySelectorAll('input,textarea').forEach((e) => (e.spellcheck = false)));
  await p.keyboard.type(text, { delay });
}
async function smoothScroll(dy, ms = 1400) {
  const n = Math.round(ms / 16);
  for (let i = 0; i < n; i++) { await p.mouse.wheel(0, dy / n); await sleep(16); }
}
async function scrollToTop(ms = 700) { await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' })); await sleep(ms); }
const pulse = (sel) => p.evaluate((s) => document.querySelector(s)?.classList.add('__pulse'), sel);
const unpulse = () => p.evaluate(() => document.querySelectorAll('.__pulse').forEach((e) => e.classList.remove('__pulse')));

// scene runner: audio clock + word-triggered actions
const marks = [];
let cur = null;
async function at(re, nth = 0) {
  const w = words[cur.id].filter((x) => re.test(x.t))[nth];
  if (!w) throw new Error('word not found: ' + re);
  const target = cur.start + AUDIO_LEAD + w.start - 0.15;
  const wait = (target - now()) * 1000;
  if (wait > 0) await sleep(wait);
}
async function scene(id, fn) {
  cur = { id, start: now() };
  await fn();
  const minEnd = cur.start + AUDIO_LEAD + dur[id] + 0.6;
  if (now() < minEnd) await sleep((minEnd - now()) * 1000);
  marks.push({ id, start: cur.start, end: now() });
  console.log(id, cur.start.toFixed(1), '->', now().toFixed(1));
}

const rail = (name) => p.locator('.rail-item', { hasText: name });
const askInput = () => p.locator('.askbar input');

await p.goto(BASE + '?lang=en');
await p.waitForSelector('#__title', { timeout: 20000 });
await sleep(200);
const trim0 = now();

await scene('title', async () => { await sleep(500); });
await p.evaluate(() => { const t = document.getElementById('__title'); t.style.opacity = '0'; setTimeout(() => t.remove(), 800); });
await sleep(900);

await scene('picker', async () => {
  await p.waitForSelector('.course-grid');
  await glide(640, 420, 500);
  const cards = p.locator('.course-card');
  await at(/sample/i);
  for (const i of [1, 2, 3, 4]) { await moveTo(cards.nth(i), 700); await sleep(250); }
  await at(/Data/i);
  await click(cards.nth(0), 800);
});

await scene('model', async () => {
  await p.waitForSelector('.rings-grid', { timeout: 30000 });
  const chip = p.locator('text=/AI model/').first();
  await moveTo(chip, 900);
  await chip.evaluate((e) => e.classList.add('__pulse'));
  await ready(p);
  await sleep(600);
  await unpulse();
});

await scene('ask', async () => {
  await click(rail('Ask'), 700);
  await p.waitForSelector('.askbar input');
  await type(askInput(), 'What is the worst case of quicksort?', 60);
  await sleep(250);
  await p.keyboard.press('Enter');
  await p.waitForSelector('.sources-grid');
  await at(/Click/i);
  await click(p.locator('.cite').first(), 800);
  await p.waitForSelector('dialog[open] canvas', { timeout: 15000 });
});

await scene('cross', async () => {
  await p.keyboard.press('Escape');
  await sleep(500);
  await p.fill('.askbar input', '');
  await at(/Spanish/i);
  await type(askInput(), '¿Cómo funciona una tabla hash cuando hay colisiones?', 55);
  await sleep(250);
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => /Hash tables/.test(document.querySelector('main').innerText) && /Semantic match/.test(document.body.innerText), null, { timeout: 20000 });
  await at(/matches/i);
  const m = p.locator('text=Semantic match').first();
  await moveTo(m, 800);
  await pulse('.answer-card, main');
  await sleep(100); await unpulse();
});

await scene('refuse', async () => {
  await p.fill('.askbar input', '');
  await sleep(300);
  await type(askInput(), 'What is the capital of France?', 55);
  await sleep(250);
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => /Not in your lectures/.test(document.body.innerText), null, { timeout: 15000 });
  await at(/instead/i);
  await smoothScroll(180, 900);
});

await scene('practice', async () => {
  await click(rail('Practice'), 700);
  await p.waitForSelector('.exam-controls');
  await at(/style/i);
  await moveTo(p.locator('.exam-controls').first(), 900);
  await at(/Then/i);
  await click(p.locator('.exam-controls .btn.primary'), 700);
  await p.waitForSelector('.q-prompt');
  await sleep(500);
  const qs = p.locator('.q-prompt');
  const n = await qs.count();
  await at(/answer/i);
  for (let i = 0; i < Math.min(n, 4); i++) {
    const q = qs.nth(i).locator('xpath=..');
    const opt = q.locator('label, .opt-tile, [role=radio]').nth(i % 2);
    if (await opt.count()) { await click(opt, 650); await sleep(150); }
  }
  const ta = p.locator('textarea').first();
  if (await ta.count()) {
    await type(ta, 'Quicksort picks a pivot and partitions the array around it. The average case is O(n log n), but the worst case is O(n²).', 22);
  }
});

await scene('grade', async () => {
  await click(p.locator('.exam-foot .btn.primary'), 800);
  await p.waitForSelector('.exam-result-card', { timeout: 15000 });
  await sleep(300);
  await scrollToTop(600);
  await at(/Multiple/i);
  await smoothScroll(520, 1800);
  await at(/mistake/i);
  await smoothScroll(520, 1800);
  const src = p.locator('text=/View source|Source/').first();
  await sleep(300);
});

await scene('progress', async () => {
  await scrollToTop(500);
  await click(rail('Progress'), 800);
  await p.waitForSelector('main h1');
  await sleep(500);
  const tile = p.locator('.topic-tile').first();
  if (await tile.count()) await moveTo(tile, 800);
  await at(/Missed/i);
  await click(rail('Practice'), 700);
  const cardsTab = p.locator('button', { hasText: /^Cards/ }).first();
  await click(cardsTab, 700);
  await p.waitForSelector('.flip-scene', { timeout: 10000 }).catch(() => {});
  await at(/spaced/i);
  const reveal = p.locator('.flip-scene .btn.primary').first();
  if (await reveal.count()) await click(reveal, 700);
});

await scene('themes', async () => {
  await at(/^Here$/i);
  await fclick(p.locator('.lang-trigger'));
  await fclick(p.locator('[role=menuitemradio]', { hasText: '日本語' }));
  await at(/back/i);
  await fclick(p.locator('.lang-trigger'));
  await fclick(p.locator('[role=menuitemradio]', { hasText: 'English' }));
  await at(/five/i);
  await fclick(p.locator('.theme-trigger'));
  await at(/dark/i);
  await fclick(p.locator('[role=menuitemradio]').nth(2), 300);   // system, paper, dark, contrast, ocean, sakura
  await at(/^here's$/i);
  await fclick(p.locator('.theme-trigger'));
  await fclick(p.locator('[role=menuitemradio]').nth(5), 300);
});

await scene('settings', async () => {
  await click(p.locator('.topbar-btn[aria-label=Settings]'), 800);
  await p.waitForSelector('main h1');
  await at(/Gemini/i);
  await smoothScroll(380, 1400);
  await moveTo(p.locator('text=Your own Gemini key for natural phrasing and photo OCR.').first(), 900);
});

await scene('end', async () => {
  await p.evaluate(() => {
    document.getElementById('__cur').style.display = 'none';
    const t = document.createElement('div'); t.id = '__end'; t.style.opacity = '0';
    t.innerHTML = '<h1>Lecture<b>Lens</b></h1><div class="url">tranhoaiphu.github.io/lecturelens</div><div class="url">github.com/TranHoaiPhu/lecturelens</div><p>Open source · free · private · on-device AI</p><small>Built with AI coding assistance (disclosed in the write-up)</small>';
    document.body.appendChild(t); requestAnimationFrame(() => (t.style.opacity = '1'));
  });
  await sleep(800);
});

await sleep(400);
await cdp.send('Page.stopScreencast');
await ctx.close();
writeFileSync('frames.json', JSON.stringify(frames));
writeFileSync('marks.json', JSON.stringify({ t0epoch: T0 / 1000, trim0, marks, errors }, null, 1));
console.log('frames', frames.length, 'errors', errors);
