import { chromium } from 'playwright-core';

const executablePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const baseUrl = process.env.BASE_URL || 'http://127.0.0.1:5340/';

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (error) => {
  errors.push(error.message);
  console.log('[pageerror]', error.message);
});
page.on('console', (msg) => {
  if (msg.type() === 'error' && !msg.text().includes('favicon')) {
    console.log('[console.error]', msg.text());
  }
});

async function go(hash, wait = 1800) {
  await page.evaluate((value) => {
    window.location.hash = value;
  }, hash);
  await page.waitForTimeout(wait);
  return page.url();
}

await page.goto(baseUrl, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);

const canvasPaint = async () =>
  page.evaluate(() => {
    const canvas = document.getElementById('people-canvas');
    const ctx = canvas.getContext('2d');
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let painted = 0;
    for (let i = 3; i < data.length; i += 4 * 200) {
      if (data[i] > 0) painted++;
    }
    return painted;
  });

await go('#/s/1/0', 3500);
console.log('persons scene canvas painted:', await canvasPaint());
console.log('legend on persons scene:', await page.locator('.legend').count());
await go('#/s/9/0', 3500);
console.log('towns scene objects:', await page.locator('.object').count());
console.log('towns scene visible labels:', await page.locator('.chrome-state text').count());
await page.screenshot({ path: 'scripts/shots/towns.png' });
await go('#/s/10/0', 3500);
console.log('towns labels objects:', await page.locator('.object').count());
console.log('towns legend:', await page.locator('.legend').count());
await page.screenshot({ path: 'scripts/shots/towns-labels.png' });
await go('#/s/11/0', 4000);
console.log('dates scene objects:', await page.locator('.object').count());
console.log('dates event labels before step:', await page.locator('.chrome-state text').count());
await page.screenshot({ path: 'scripts/shots/dates.png' });
await go('#/s/11/1', 4000);
console.log('dates scene step 2 objects:', await page.locator('.object').count());
console.log('dates event labels after step:', await page.locator('.chrome-state text').count());
await page.screenshot({ path: 'scripts/shots/dates-events.png' });

// back to persons: cloud must still be there
await go('#/s/1/0', 4000);
console.log('persons scene canvas painted after return:', await canvasPaint());

// gold legend
console.log('persons legend after return:', await page.locator('.legend').count());

// cluster cards: up to three story cards around the cluster
await go('#/s/6/0', 3500);
for (const genre of ['иконопись', 'дразнилка', 'загадка', 'календарная запись', 'заговор']) {
  const area = page.locator(`[data-cluster="${genre}"]`);
  const count = await area.count();
  if (!count) {
    console.log('cluster missing:', genre);
    continue;
  }
  await area.first().click({ force: true });
  await page.waitForTimeout(280);
  const cards = await page.locator('.story-card').count();
  const numbers = await page.locator('.story-card__number').allInnerTexts();
  console.log(genre, '→ story cards:', cards, '|', numbers.join(', '));
}
console.log('dimmed elements after click:', await page.locator('.is-cluster-dim').count());
console.log('page errors:', errors);
await browser.close();

