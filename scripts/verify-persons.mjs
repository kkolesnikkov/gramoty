import { chromium } from 'playwright-core';
const executablePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://127.0.0.1:5350/', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
const tick = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
const countColor = (hex, tolerance = 30) => page.evaluate(({ hex, tolerance }) => {
  const c = document.getElementById('people-canvas');
  const ctx = c.getContext('2d');
  const data = ctx.getImageData(0, 0, c.width, c.height).data;
  const t = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 40) continue;
    if (Math.abs(data[i] - t[0]) < tolerance && Math.abs(data[i + 1] - t[1]) < tolerance && Math.abs(data[i + 2] - t[2]) < tolerance) count++;
  }
  return count;
}, { hex, tolerance });

// Пол: 480 синих + 42 красных + 1240 серых из 1762
await page.evaluate(() => { window.location.hash = '#/s/1/1'; });
await page.waitForTimeout(3400);
await tick();
const blue = await countColor('#4c78a8');
const red = await countColor('#c94a4a');
const gray = await countColor('#808080', 22);
console.log('male px:', blue, '(480 точек, ~47–55 тыс. ожидаемо)');
console.log('female px:', red, '(42 точки, ~4–5 тыс. ожидаемо)');
console.log('gray px:', gray, '(1240 точек)');
console.log('legend items:', await page.locator('.legend-item').count(), '(должно быть 2: без серых)');
const legendTexts = await page.evaluate(() => [...document.querySelectorAll('.legend-item span:last-child')].map((el) => el.textContent));
console.log('legend labels:', legendTexts.join(' | '));
// Проверка наборов через консольные счётчики невозможно — проверяем относительные пропорции:
console.log('пропорция blue:red по px:', (blue / red).toFixed(1), '(ожидается ≈', (480 / 42).toFixed(1), ')');
await page.screenshot({ path: 'scripts/shots/persons-gender.png' });
await browser.close();

