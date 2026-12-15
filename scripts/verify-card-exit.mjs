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

// 1. Кнопка закрытия не накладывается на дату
await go('#/s/1/0', 300);
// клик по точке в облаке — но на 1/0 нет svg-объектов; откроем через 5/0 кластер→карточку, и через 7/0
await go('#/s/8/0', 3400);
await tick();
const overlap = await page.evaluate(() => {
  const close = document.querySelector('.card__close').getBoundingClientRect();
  const date = document.querySelector('.card__date').getBoundingClientRect();
  const ox = Math.min(close.right, date.right) - Math.max(close.left, date.left);
  const oy = Math.min(close.bottom, date.bottom) - Math.max(close.top, date.top);
  return { overlapX: Math.round(ox), overlapY: Math.round(oy), intersects: ox > 0 && oy > 0, dateRight: Math.round(date.right), closeLeft: Math.round(close.left) };
});
console.log('закрытие/дата пересекаются:', overlap.intersects, '| перекрытие:', overlap.overlapX, '×', overlap.overlapY, '| дата справа =', overlap.dateRight, ', кнопка слева =', overlap.closeLeft);

// 2. Плавность ухода карточки влево: серия замеров x каждые ~80мс
await page.evaluate(() => { window.location.hash = '#/s/9/0'; });
const xs = [];
for (let i = 0; i < 8; i++) {
  await page.waitForTimeout(75);
  xs.push(await page.evaluate(() => {
    const el = document.querySelector('.card');
    if (el.hidden) return null;
    return Math.round(el.getBoundingClientRect().left);
  }));
}
console.log('x позиции при уходе:', JSON.stringify(xs));
let bumps = 0; let prev = Infinity;
for (const x of xs) { if (x !== null) { if (x > prev + 2) bumps++; prev = x; } }
console.log('рывков вверх (нестабильность):', bumps, '(0 = плавно)');
await page.waitForTimeout(800);
const fin = await page.evaluate(() => ({ hidden: document.querySelector('.card').hidden, css: document.querySelector('.card').style.cssText }));
console.log('итог: hidden =', fin.hidden, '| inline-стили очищены =', fin.css === '');
console.log('page errors:', errors.length ? errors : 'нет');
await browser.close();

