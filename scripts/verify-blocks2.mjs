import { chromium } from 'playwright-core';
const executablePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://127.0.0.1:5350/', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
const tick = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
async function go(hash, wait) { await page.evaluate((v) => { window.location.hash = v; }, hash); await page.waitForTimeout(wait); }

// 6/0: центры облаков по цветам заливки
await go('#/s/7/0', 2600);
await tick();
const clouds = await page.evaluate(() => {
  const map = { '0, 76, 158': 'private', '116, 116, 116': 'other' };
  const sums = { private: { x: 0, n: 0 }, other: { x: 0, n: 0 } };
  for (const el of document.querySelectorAll('.object')) {
    if (el.style.display === 'none') continue;
    const shape = el.querySelector('.object-shape');
    const rgb = getComputedStyle(shape).fill.match(/\d+, \d+, \d+/)?.[0];
    const key = map[rgb];
    if (!key) continue;
    const r = el.getBoundingClientRect();
    sums[key].x += r.x + r.width / 2;
    sums[key].n += 1;
  }
  return {
    privateX: Math.round(sums.private.x / Math.max(1, sums.private.n)),
    privateN: sums.private.n,
    otherX: Math.round(sums.other.x / Math.max(1, sums.other.n)),
    otherN: sums.other.n,
  };
});
console.log('6/0: «частные письма» центр x =', clouds.privateX, '(', clouds.privateN, 'точек ) — справа');
console.log('6/0: «остальные жанры» центр x =', clouds.otherX, '(', clouds.otherN, 'точек ) — слева');

// 7/0: точный тайминг паузы
await go('#/s/7/0', 400);
await go('#/s/8/0', 1700);
await tick();
const midPause = await page.evaluate(() => ({ cardHidden: document.querySelector('.card').hidden }));
await page.waitForTimeout(600);
await tick();
const afterPause = await page.evaluate(() => {
  const el = [...document.querySelectorAll('.object')].find((el) => el.dataset.id === '001');
  return { cardHidden: document.querySelector('.card').hidden, dotW: el ? Math.round(el.getBoundingClientRect().width) : null };
});
console.log('7/0: через ~1.7s (облако сформировано, пауза идёт): карточка скрыта =', midPause.cardHidden);
console.log('7/0: через ~2.3s (после паузы 0.5s): карточка скрыта =', afterPause.cardHidden, ', точка №1 =', afterPause.dotW, 'px');
await browser.close();

