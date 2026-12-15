// Мобильная проверка: нижняя панель-аннотация, графики сверху, карточки кластеров.
import { chromium } from 'playwright-core';

const executablePath =
  process.env.CHROME_PATH ||
  'C:/Program Files/Google/Chrome/Application/chrome.exe';
const baseUrl = process.env.BASE_URL || 'http://127.0.0.1:5350/';

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});
page.on('pageerror', (error) => console.log('[pageerror]', error.message));

await page.goto(baseUrl, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);

async function go(hash, wait = 1600) {
  await page.evaluate((value) => {
    window.location.hash = value;
  }, hash);
  await page.waitForTimeout(wait);
}

// Boxplot: chart margins responsive, panel is a bottom sheet.
await go('#/s/4/0', 1800);
const panel = await page.locator('.copy-panel').evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) };
});
console.log('mobile panel rect:', JSON.stringify(panel));
console.log('mobile panel at bottom:', panel.bottom > 600);
await page.screenshot({ path: 'scripts/shots/mobile-boxplot.png' });

// Towns: bars must start after the small left margin and fill the width.
await go('#/s/9/0', 3000);
const firstBar = await page.locator('.chrome-state rect').first().evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { left: Math.round(r.left), width: Math.round(r.width) };
});
console.log('mobile first bar:', JSON.stringify(firstBar));
await page.screenshot({ path: 'scripts/shots/mobile-towns.png' });

// Dates.
await go('#/s/11/0', 1800);
await page.screenshot({ path: 'scripts/shots/mobile-dates.png' });

// Rare cluster cards on mobile: up to 2 compact cards.
await go('#/s/6/0', 1800);
const area = page.locator('[data-cluster="иконопись"]');
console.log('cluster areas:', await area.count());
await area.first().click({ force: true });
await page.waitForTimeout(350);
console.log('mobile cluster cards:', await page.locator('.story-card').count());
const cardRect = await page.locator('.story-card').first().evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { top: Math.round(r.top), width: Math.round(r.width) };
});
console.log('mobile cluster card rect:', JSON.stringify(cardRect));
await page.screenshot({ path: 'scripts/shots/mobile-cluster.png' });

await browser.close();

