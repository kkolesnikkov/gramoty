import { chromium } from 'playwright-core';
const executablePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://127.0.0.1:5350/', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
const tick = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
async function go(hash, wait) { await page.evaluate((v) => { window.location.hash = v; }, hash); await page.waitForTimeout(wait); }

// Редкие жанры: карточки в фиксированном месте под аннотацией
await go('#/s/6/0', 2600);
const copyBottom = await page.evaluate(() => Math.round(document.querySelector('.copy-panel').getBoundingClientRect().bottom));
await page.locator('[data-cluster="иконопись"]').first().click({ force: true });
await page.waitForTimeout(500);
await tick();
const rare = await page.evaluate((copyBottom) => {
  const cards = [...document.querySelectorAll('.story-card')].map((el) => {
    const r = el.getBoundingClientRect();
    const img = el.querySelector('.story-card__image');
    return {
      doc: el.dataset.doc,
      l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height),
      imgH: img ? Math.round(img.getBoundingClientRect().height) : 0,
      fallback: el.textContent.includes('Прорись недоступна'),
    };
  });
  const overlaps = [];
  for (let i = 0; i < cards.length; i++) {
    for (let j = i + 1; j < cards.length; j++) {
      const a = cards[i], b = cards[j];
      const ox = Math.min(a.l + a.w, b.l + b.w) - Math.max(a.l, b.l);
      const oy = Math.min(a.t + a.h, b.t + b.h) - Math.max(a.t, b.t);
      if (ox > 0 && oy > 0) overlaps.push([i, j]);
    }
  }
  return { cards, overlaps, copyBottom };
}, copyBottom);
console.log('copy panel bottom:', rare.copyBottom);
for (const c of rare.cards) console.log(`карточка № ${c.doc}: (${c.l},${c.t}) ${c.w}×${c.h}, прорись ${c.imgH}px, fallback=${c.fallback}`);
console.log('наложения:', JSON.stringify(rare.overlaps));
console.log('все карточки ниже аннотации:', rare.cards.every((c) => c.t >= rare.copyBottom));
await page.screenshot({ path: 'scripts/shots/scene5.png' });

// Большая карточка: прорись 260px, без fallback-надписи
await page.evaluate(() => { window.location.hash = '#/s/8/0'; });
await page.waitForTimeout(3400);
await tick();
const big = await page.evaluate(() => {
  const card = document.querySelector('.card');
  const img = card.querySelector('.card__image');
  return {
    imgVisible: img && img.style.display !== 'none' && getComputedStyle(img.parentElement).display !== 'none',
    imgH: img ? Math.round(img.getBoundingClientRect().height) : 0,
    fallbackText: card.textContent.includes('Прорись недоступна'),
  };
});
console.log('большая карточка: прорись видна =', big.imgVisible, ', высота =', big.imgH, 'px, fallback =', big.fallbackText);
await page.screenshot({ path: 'scripts/shots/first-gramota.png' });

// Истории: карточки fan с крупными прорисями и без наложений (Онфим, 4 карточки)
await go('#/s/2/0', 3400);
await tick();
const fan = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('.story-card')].map((el) => {
    const r = el.getBoundingClientRect();
    const img = el.querySelector('.story-card__image');
    return { l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), imgH: img ? Math.round(img.getBoundingClientRect().height) : 0 };
  });
  const overlaps = [];
  for (let i = 0; i < cards.length; i++) {
    for (let j = i + 1; j < cards.length; j++) {
      const a = cards[i], b = cards[j];
      const ox = Math.min(a.l + a.w, b.l + b.w) - Math.max(a.l, b.l);
      const oy = Math.min(a.t + a.h, b.t + b.h) - Math.max(a.t, b.t);
      if (ox > 0 && oy > 0) overlaps.push([i, j]);
    }
  }
  return { cards, overlaps };
});
console.log('Онфим карточек:', fan.cards.length, '| прориси:', fan.cards.map((c) => c.imgH).join('/'), '| наложения:', JSON.stringify(fan.overlaps));
await browser.close();

