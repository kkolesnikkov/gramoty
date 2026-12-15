// Reduced motion + титульная прорись №24 + доступность карточки.
import { chromium } from 'playwright-core';

const executablePath =
  process.env.CHROME_PATH ||
  'C:/Program Files/Google/Chrome/Application/chrome.exe';
const baseUrl = process.env.BASE_URL || 'http://127.0.0.1:5350/';

const browser = await chromium.launch({ executablePath, headless: true });

/* ── 1. prefers-reduced-motion: reduce ─────────────── */
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'reduce',
});
const page = await ctx.newPage();
page.on('pageerror', (error) => console.log('[pageerror]', error.message));
await page.goto(baseUrl, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);

// Облако людей должно появиться мгновенно (без 1-секундного reveal).
// Переход до enter занимает ~1.5s, поэтому ждём с запасом.
await page.evaluate(() => { window.location.hash = '#/s/1/0'; });
await page.waitForTimeout(2500);
const painted = await page.evaluate(() => {
  const c = document.getElementById('people-canvas');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let p = 0;
  for (let i = 3; i < d.length; i += 800) if (d[i] > 0) p++;
  return p;
});
console.log('reduced: canvas painted right away:', painted > 100);
// Легенда при reduced motion появляется после сокращённой задержки (~250мс).
console.log('reduced: gold legend visible:', (await page.locator('.legend').count()) === 1);

// Слайд 7 → 8: карточка должна скрыться сразу (без анимации посадки).
await page.evaluate(() => { window.location.hash = '#/s/8/0'; });
await page.waitForTimeout(2500);
await page.locator('#next').click();
await page.waitForTimeout(600);
console.log('reduced: card hidden right after landing:', await page.evaluate(() => document.querySelector('.card').hidden));
await ctx.close();

/* ── 2. Титульная прорись №24 и a11y ───────────────── */
const page2 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page2.on('pageerror', (error) => console.log('[pageerror]', error.message));
await page2.goto(baseUrl, { waitUntil: 'networkidle' });
await page2.waitForTimeout(3000);
const introState = await page2.evaluate(() => {
  const fig = document.querySelector('.intro-figure');
  if (!fig) return null;
  const img = fig.querySelector('img');
  return {
    caption: fig.querySelector('figcaption')?.textContent?.slice(0, 60) || null,
    imgLoaded: img ? img.complete && img.naturalWidth > 0 : false,
    link: fig.querySelector('a')?.href || null,
  };
});
console.log('intro figure:', JSON.stringify(introState));

// Доступность карточки: aria-label и фокус на кнопку закрытия.
await page2.evaluate(() => { window.location.hash = '#/s/8/0'; });
await page2.waitForTimeout(3600);
const cardA11y = await page2.evaluate(() => {
  const el = document.querySelector('.card');
  const closeBtn = el.querySelector('.card__close');
  return {
    hidden: el.hidden,
    ariaLabel: el.getAttribute('aria-label'),
    focused: document.activeElement === closeBtn,
  };
});
console.log('card a11y:', JSON.stringify(cardA11y));
// Обычный режим: фокус не должен перехватываться при открытии сцены.
console.log('card aria-label set:', Boolean(cardA11y.ariaLabel));

// Кластеры: клавиатурный доступ (tab + Enter).
await page2.evaluate(() => { window.location.hash = '#/s/6/0'; });
await page2.waitForTimeout(2600);
const clusterA11y = await page2.evaluate(() => {
  const area = document.querySelector('[data-cluster="иконопись"]');
  return {
    tabindex: area?.getAttribute('tabindex'),
    role: area?.getAttribute('role'),
    ariaLabel: (area?.getAttribute('aria-label') || '').slice(0, 60),
  };
});
console.log('cluster a11y:', JSON.stringify(clusterA11y));
await page2.locator('[data-cluster="иконопись"]').focus();
await page2.keyboard.press('Enter');
await page2.waitForTimeout(400);
console.log('cluster keyboard → cards:', await page2.locator('.story-card').count());

await browser.close();

