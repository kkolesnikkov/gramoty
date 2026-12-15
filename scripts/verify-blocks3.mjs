import { chromium } from 'playwright-core';
const executablePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message); });
await page.goto('http://127.0.0.1:5350/', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
const tick = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
async function go(hash, wait) { await page.evaluate((v) => { window.location.hash = v; }, hash); await page.waitForTimeout(wait); }

// 1. Редкие жанры: 5 карточек у иконописи, сетка 3 колонки, окошки под прориси
await go('#/s/6/0', 2600);
const copyBottom = await page.evaluate(() => Math.round(document.querySelector('.copy-panel').getBoundingClientRect().bottom));
await page.locator('[data-cluster="иконопись"]').first().click({ force: true });
await page.waitForTimeout(900);
await tick();
const rare = await page.evaluate(() => {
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
console.log('иконопись карточек:', rare.cards.length, '(все 5)');
for (const c of rare.cards) console.log(`  № ${c.doc}: (${c.l},${c.t}) ${c.w}×${c.h}, прорись ${c.imgH}px, загружена=${c.loaded}`);
console.log('наложения:', JSON.stringify(rare.overlaps));
await page.screenshot({ path: 'scripts/shots/scene5.png' });

// 2. Категория из 2 карточек — та же сетка, 2 колонки
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
await page.locator('[data-cluster="загадка"]').first().click({ force: true });
await page.waitForTimeout(700);
const riddle = await page.evaluate(() => [...document.querySelectorAll('.story-card')].map((el) => {
  const r = el.getBoundingClientRect();
  return { doc: el.dataset.doc, l: Math.round(r.left), t: Math.round(r.top) };
}));
console.log('загадка карточки:', JSON.stringify(riddle));

// 3. Составные прориси 1215/1199 и 607/562 загружаются
const comp = await page.evaluate(async () => {
  const load = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res({ ok: true, w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => res({ ok: false }); i.src = src; });
  return {
    c1215: await load('card-images/gramota-1215-1199.jpg'),
    c607: await load('card-images/gramota-607-562.jpg'),
  };
});
console.log('прорись 1215/1199:', JSON.stringify(comp.c1215), '| прорись 607/562:', JSON.stringify(comp.c607));

// 4. Карточка №1 в большой карточке + уход влево на 8/0
await go('#/s/8/0', 3400);
const bigCard = await page.evaluate(() => {
  const img = document.querySelector('.card .card__image');
  return { visible: !document.querySelector('.card').hidden, imgH: img ? Math.round(img.getBoundingClientRect().height) : 0, loaded: img && img.complete && img.naturalWidth > 0, fallback: document.querySelector('.card').textContent.includes('Прорись недоступна') };
});
console.log('большая карточка: видна =', bigCard.visible, ', прорись', bigCard.imgH + 'px', ', загружена =', bigCard.loaded, ', fallback =', bigCard.fallback);
await page.locator('#next').click();
await page.waitForTimeout(350);
const leaving = await page.evaluate(() => {
  const el = document.querySelector('.card');
  return { visible: !el.hidden, x: Math.round(el.getBoundingClientRect().left) };
});
await page.waitForTimeout(900);
const gone = await page.evaluate(() => ({ hidden: document.querySelector('.card').hidden, css: document.querySelector('.card').style.cssText }));
console.log('уход влево: через 350мс карточка видна =', leaving.visible, ', x =', leaving.x, '(движется влево)');
console.log('после ухода: hidden =', gone.hidden, '| cssText пуст =', gone.css === '');
console.log('page errors:', errors.length ? errors : 'нет');
await page.screenshot({ path: 'scripts/shots/towns.png' });
await browser.close();

