import { chromium } from 'playwright-core';
const executablePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://127.0.0.1:5350/', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
const tick = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
const countColor = (hex, tol = 30) => page.evaluate(({ hex, tol }) => {
  const c = document.getElementById('people-canvas');
  const ctx = c.getContext('2d');
  const data = ctx.getImageData(0, 0, c.width, c.height).data;
  const t = [parseInt(hex.slice(1,3),16), parseInt(hex.slice(3,5),16), parseInt(hex.slice(5,7),16)];
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i+3] < 40) continue;
    if (Math.abs(data[i]-t[0]) < tol && Math.abs(data[i+1]-t[1]) < tol && Math.abs(data[i+2]-t[2]) < tol) n++;
  }
  return n;
}, { hex, tol });

// Вход в историю Онфима
await page.evaluate(() => { window.location.hash = '#/s/2/0'; });
await page.waitForTimeout(3400);
await tick();
const onfimOrange = await countColor('#e47200');
console.log('Онфим orange px (после входа):', onfimOrange);

// Переход к следующей истории — измеряем моменты
await page.evaluate(() => { window.location.hash = '#/s/2/1'; });
await page.waitForTimeout(1000);
await tick();
const at1s = await countColor('#e47200');
await page.waitForTimeout(1400); // ~2.4s после смены
await tick();
const at24 = await countColor('#e47200');
await page.waitForTimeout(1400); // ~3.8s
await tick();
const at38 = await countColor('#e47200');
console.log('orange px: на 1.0s =', at1s, '(старая история ещё видна — переход идёт)');
console.log('orange px: на 2.4s =', at24, '(смена подсветки уже прошла/идёт — новый герой)');
console.log('orange px: на 3.8s =', at38, '(сошлось)');
const cards = await page.evaluate(() => [...document.querySelectorAll('.story-card__number')].map((el) => el.textContent));
console.log('карточки после перехода:', cards.join(', '), '| URL:', await page.evaluate(() => location.hash));
await browser.close();
