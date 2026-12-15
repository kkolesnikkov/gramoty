import { chromium } from 'playwright-core';
const executablePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ executablePath, headless: true });
const errors = [];
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message); });
await page.goto('http://127.0.0.1:5350/', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
const tick = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
async function go(hash, wait) { await page.evaluate((v) => { window.location.hash = v; }, hash); await page.waitForTimeout(wait); }

await go('#/s/3/0', 3400);
await tick();
await page.waitForTimeout(1200);
await tick();
const swearing = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('.story-card')].map((el) => {
    const r = el.getBoundingClientRect();
    const img = el.querySelector('.story-card__image');
    return { doc: el.dataset.doc, l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), imgH: img ? Math.round(img.getBoundingClientRect().height) : 0, loaded: img && img.complete && img.naturalWidth > 0 };
  });
  const overlaps = [];
  for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
    const a = cards[i], b = cards[j];
    if (Math.min(a.l + a.w, b.l + b.w) - Math.max(a.l, b.l) > 0 && Math.min(a.t + a.h, b.t + b.h) - Math.max(a.t, b.t) > 0) overlaps.push([i, j]);
  }
  return { cards, overlaps };
});
for (const c of swearing.cards) console.log(`  ${c.doc}: (${c.l},${c.t}) ${c.w}×${c.h}, прорись ${c.imgH}px, загружена=${c.loaded}`);
console.log('наложения:', JSON.stringify(swearing.overlaps));
await page.screenshot({ path: 'scripts/shots/swearing.png' });

// 8/0: карточка первой грамоты (длинное ожидание)
await go('#/s/8/0', 3800);
await tick();
const g8 = await page.evaluate(() => ({ hidden: document.querySelector('.card').hidden, aria: document.querySelector('.card').getAttribute('aria-label') }));
console.log('8/0: карточка видна =', !g8.hidden, '|', g8.aria);
console.log('page errors:', errors.length ? errors : 'нет');
await browser.close();
