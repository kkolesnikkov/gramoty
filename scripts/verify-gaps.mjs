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

const checkGaps = () => page.evaluate(() => {
  const cards = [...document.querySelectorAll('.story-card')].map((el) => {
    const r = el.getBoundingClientRect();
    return { doc: el.dataset.doc, l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  });
  // вертикальные зазоры внутри каждой колонки (по совпадению left)
  const byCol = {};
  for (const c of cards) { (byCol[c.l] ??= []).push(c); }
  const vGaps = [];
  for (const col of Object.values(byCol)) {
    col.sort((a, b) => a.t - b.t);
    for (let i = 1; i < col.length; i++) vGaps.push(col[i].t - (col[i - 1].t + col[i - 1].h));
  }
  const overlaps = [];
  for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
    const a = cards[i], b = cards[j];
    if (Math.min(a.l + a.w, b.l + b.w) - Math.max(a.l, b.l) > 0 && Math.min(a.t + a.h, b.t + b.h) - Math.max(a.t, b.t) > 0) overlaps.push([i, j]);
  }
  const hGapSameRow = cards.length >= 2 ? Math.round(cards[1].l - (cards[0].l + cards[0].w)) : null;
  return { cards, vGaps, hGapSameRow, overlaps };
});

// Галерея (3/0): 4 карточки, 2 колонки
await go('#/s/3/0', 3600);
await tick();
const g = await checkGaps();
console.log('галерея 3/0:');
for (const c of g.cards) console.log(`  ${c.doc}: (${c.l},${c.t}) ${c.w}×${c.h}`);
console.log('вертикальные зазоры:', JSON.stringify(g.vGaps), '| горизонтальный зазор:', g.hGapSameRow, '| наложения:', JSON.stringify(g.overlaps));

// Редкие жанры: иконопись (5 карточек, 3 колонки) и загадка (2 карточки)
await go('#/s/6/0', 2600);
await page.locator('[data-cluster="иконопись"]').first().click({ force: true });
await page.waitForTimeout(1200);
await tick();
const r5 = await checkGaps();
console.log('иконопись (5 карточек): вертикальные зазоры:', JSON.stringify(r5.vGaps), '| наложения:', JSON.stringify(r5.overlaps));
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
await page.locator('[data-cluster="загадка"]').first().click({ force: true });
await page.waitForTimeout(1000);
await tick();
const r2 = await checkGaps();
console.log('загадка (2 карточки): горизонтальный зазор:', r2.hGapSameRow, '| наложения:', JSON.stringify(r2.overlaps));

// Веер историй: Онфим (4 карточки вокруг точки)
await go('#/s/2/0', 3400);
await tick();
const fan = await checkGaps();
console.log('веер Онфим: вертикальные зазоры:', JSON.stringify(fan.vGaps), '| наложения:', JSON.stringify(fan.overlaps));
console.log('page errors:', errors.length ? errors : 'нет');
await browser.close();
