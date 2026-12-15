import { chromium } from 'playwright-core';
const executablePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ executablePath, headless: true });
const errors = [];
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message); });
await page.goto('http://127.0.0.1:5350/', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
const tick = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
const imagesSettled = () =>
  page
    .waitForFunction(
      () =>
        [...document.querySelectorAll('.story-card .story-card__image')].every(
          (img) => img.complete,
        ),
      { timeout: 8000 },
    )
    .then(() => page.waitForTimeout(150))
    .catch(() => {});
async function go(hash, wait) { await page.evaluate((v) => { window.location.hash = v; }, hash); await page.waitForTimeout(wait); }

const checkFull = () => page.evaluate(() => {
  const cards = [...document.querySelectorAll('.story-card')].map((el) => {
    const r = el.getBoundingClientRect();
    return {
      doc: el.dataset.doc,
      l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height),
      ancient: Boolean(el.querySelector('.story-card__ancient')?.textContent.length),
      translation: Boolean(el.querySelector('.story-card__translation')?.textContent.length),
      meta: el.querySelector('.story-card__meta')?.textContent.slice(0, 70) || null,
      interactive: el.getAttribute('role') === 'button',
    };
  });
  const overlaps = [];
  for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
    const a = cards[i], b = cards[j];
    if (Math.min(a.l + a.w, b.l + b.w) - Math.max(a.l, b.l) > 0 && Math.min(a.t + a.h, b.t + b.h) - Math.max(a.t, b.t) > 0) overlaps.push([i, j]);
  }
  const byCol = {};
  for (const c of cards) (byCol[c.l] ??= []).push(c);
  const vGaps = [];
  for (const col of Object.values(byCol)) {
    col.sort((a, b) => a.t - b.t);
    for (let i = 1; i < col.length; i++) vGaps.push(col[i].t - (col[i - 1].t + col[i - 1].h));
  }
  return { cards, overlaps, vGaps };
});

// Галерея «Ругались»
await go('#/s/3/0', 3600);
await imagesSettled();
await tick();
const gal = await checkFull();
console.log('галерея: карточек =', gal.cards.length);
for (const c of gal.cards) console.log(`  ${c.doc}: ${c.w}×${c.h} @(${c.l},${c.t}) оригинал=${c.ancient} перевод=${c.translation} role=button:${c.interactive}`);
console.log('  meta[0]:', gal.cards[0]?.meta);
console.log('  зазоры:', JSON.stringify(gal.vGaps), '| наложения:', JSON.stringify(gal.overlaps));
await page.screenshot({ path: 'scripts/shots/swearing.png' });

// Клик по полной карточке ничего не открывает
await page.locator('.story-card').first().click();
await page.waitForTimeout(300);
console.log('клик по карточке галереи → большая карточка видна =', !(await page.evaluate(() => document.querySelector('.card').hidden)));

// Редкие жанры: полные карточки
await go('#/s/6/0', 2600);
await page.locator('[data-cluster="иконопись"]').first().click({ force: true });
await imagesSettled();
await tick();
const rare = await checkFull();
console.log('редкие (иконопись): карточек =', rare.cards.length);
for (const c of rare.cards) console.log(`  ${c.doc}: ${c.w}×${c.h} @(${c.l},${c.t}) оригинал=${c.ancient} перевод=${c.translation} role=button:${c.interactive}`);
console.log('  meta[0]:', rare.cards[0]?.meta);
console.log('  зазоры:', JSON.stringify(rare.vGaps), '| наложения:', JSON.stringify(rare.overlaps));
await page.screenshot({ path: 'scripts/shots/scene5.png' });

// Веер историй не сломан: клик открывает большую карточку
await go('#/s/2/0', 3400);
await page.locator('.story-card').first().click();
await page.waitForTimeout(300);
console.log('веер: клик по карточке → большая видна =', !(await page.evaluate(() => document.querySelector('.card').hidden)));
console.log('page errors:', errors.length ? errors : 'нет');
await browser.close();

