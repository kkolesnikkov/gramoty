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

// 1. Боксплот 3/0: тёмно-коричневые негрупповые + мгновенная подмена на 4/0
await go('#/s/4/0', 2800);
const boxColors = await page.evaluate(() => {
  const rects = [...document.querySelectorAll('.chrome-state rect')];
  const fills = {};
  for (const r of rects) { const f = r.getAttribute('fill'); fills[f] = (fills[f] || 0) + 1; }
  return fills;
});
console.log('3/0 fills:', JSON.stringify(boxColors));
const chromeSnapshot = await page.evaluate(() => {
  const root = document.querySelector('.chrome-state');
  const first = root?.querySelector('rect');
  return { opacity: getComputedStyle(root).opacity, firstRect: first ? { x: first.getAttribute('x'), y: first.getAttribute('y'), w: first.getAttribute('width') } : null };
});
await go('#/s/4/0', 300);
const midSwap = await page.evaluate(() => {
  // Сразу после начала перехода: chrome мгновенно подменён (не погас)
  const roots = document.querySelectorAll('.chrome-state');
  const root = roots[roots.length - 1];
  return { roots: roots.length, opacity: root ? getComputedStyle(root).opacity : null };
});
console.log('4/0 через 300мс: chrome корней =', midSwap.roots, 'opacity нового =', midSwap.opacity, '(должно быть 1 — мгновенная подмена, без фейда)');
await tick();
await go('#/s/4/0', 1200);
const chrome4 = await page.evaluate(() => {
  const root = document.querySelector('.chrome-state');
  const line = [...document.querySelectorAll('.chrome-state line')].find((l) => l.getAttribute('stroke') === '#B85C5C');
  return { line1300: Boolean(line), rootOpacity: getComputedStyle(root).opacity };
});
console.log('4/0: линия 1300 есть =', chrome4.line1300);
await go('#/s/4/0', 400);
const backSwap = await page.evaluate(() => {
  const roots = document.querySelectorAll('.chrome-state');
  const root = roots[roots.length - 1];
  return { roots: roots.length, opacity: root ? getComputedStyle(root).opacity : null };
});
console.log('3/0 обратный через 400мс: корней =', backSwap.roots, 'opacity =', backSwap.opacity);
await page.screenshot({ path: 'scripts/shots/boxplot.png' });

// 2. Частные письма: легенды нет, облака поменяны, точки крупнее
await go('#/s/7/0', 2600);
await tick();
const tc = await page.evaluate(() => {
  const legend = document.querySelector('.legend');
  const dots = [...document.querySelectorAll('.object')].filter((el) => el.style.display !== 'none');
  const sizeOf = (fill) => {
    const sample = dots.filter((el) => el.querySelector('.object-shape')?.getAttribute('fill') === fill || getComputedStyle(el.querySelector('.object-shape')).fill.includes(fill === 'private' ? '0, 76, 158' : '116'));
    return null;
  };
  // размеры через rect первого узла каждого кластера по x
  const positions = dots.map((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width };
  });
  const left = positions.filter((p) => p.x < 720).slice(0, 50);
  const right = positions.filter((p) => p.x >= 720).slice(0, 50);
  const avg = (arr) => arr.length ? Math.round(arr.reduce((s, p) => s + p.w, 0) / arr.length * 10) / 10 : 0;
  return {
    legend: Boolean(legend),
    leftAvgW: avg(left), rightAvgW: avg(right),
    leftCount: left.length, rightCount: right.length,
    leftCenterX: Math.round(left.reduce((s, p) => s + p.x, 0) / Math.max(1, left.length)),
    rightCenterX: Math.round(right.reduce((s, p) => s + p.x, 0) / Math.max(1, right.length)),
  };
});
console.log('6/0: legend =', tc.legend, '| размер точек слева/справа =', tc.leftAvgW, '/', tc.rightAvgW, '(ожидаем ~6)');
console.log('6/0: центры облаков x =', tc.leftCenterX, '/', tc.rightCenterX, '(слева — «остальные», справа — «частные»)');

// 3. Первая грамота: 0.5s пауза, затем подсветка + карточка
await go('#/s/8/0', 2400);
await tick();
const beforeCard = await page.evaluate(() => ({
  cardHidden: document.querySelector('.card').hidden,
  rects: [...document.querySelectorAll('.object')].filter((el) => el.style.display !== 'none').length,
}));
await page.waitForTimeout(900);
await tick();
const afterCard = await page.evaluate(() => {
  const el = [...document.querySelectorAll('.object')].find((el) => el.dataset.id === '001');
  const rect = el?.querySelector('.object-shape');
  const cardEl = document.querySelector('.card');
  return {
    cardHidden: cardEl.hidden,
    dotW: el ? Math.round(el.getBoundingClientRect().width) : null,
    dotFill: rect ? getComputedStyle(rect).fill : null,
    fallbackText: cardEl.textContent.includes('Прорись недоступна'),
  };
});
console.log('7/0 через 2.4s (до истечения паузы): карточка скрыта =', beforeCard.cardHidden);
console.log('7/0 после паузы: карточка видна =', !afterCard.cardHidden, '| точка №1 ширина =', afterCard.dotW, '(ожидаем ~21+)', '| fill =', afterCard.dotFill, '| «Прорись недоступна» в карточке =', afterCard.fallbackText);
console.log('page errors:', errors.length ? errors : 'нет');
await browser.close();

