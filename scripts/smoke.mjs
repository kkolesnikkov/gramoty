import { chromium } from 'playwright-core';

const executablePath =
  process.env.CHROME_PATH ||
  'C:/Program Files/Google/Chrome/Application/chrome.exe';

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const baseUrl = process.env.BASE_URL || 'http://127.0.0.1:5310/';

page.on('console', (msg) => {
  if (['error', 'warning'].includes(msg.type())) {
    console.log(`[console.${msg.type()}]`, msg.text());
  }
});
page.on('pageerror', (error) => {
  console.log('[pageerror]', error.message);
  console.log(error.stack);
});

await page.goto(baseUrl, { waitUntil: 'networkidle' });
await page.waitForTimeout(1600);
console.log('initial url:', page.url());
console.log('objects after intro:', await page.locator('.object').count());

// persons cloud
await page.evaluate(() => {
  window.location.hash = '#/s/1/0';
});
await page.waitForTimeout(1400);
const canvasPixels = await page.evaluate(() => {
  const canvas = document.getElementById('people-canvas');
  const ctx = canvas.getContext('2d');
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let painted = 0;
  for (let i = 3; i < data.length; i += 4 * 200) {
    if (data[i] > 0) painted++;
  }
  return { painted, width: canvas.width, height: canvas.height };
});
console.log('persons canvas:', canvasPixels);
await page.screenshot({ path: 'scripts/shots/persons.png' });

// go to rare-cluster scene
await page.evaluate(() => {
  window.location.hash = '#/s/6/0';
});
await page.waitForTimeout(2400);
console.log('url after hash scene 5:', page.url());
console.log('objects on scene 5:', await page.locator('.object').count());
console.log('chrome groups on scene 5:', await page.locator('.chrome-state').count());
await page.screenshot({ path: 'scripts/shots/scene5.png' });

const clusterRect = page.locator('[data-cluster="иконопись"]');
console.log('cluster click area count:', await clusterRect.count());
if (await clusterRect.count()) {
  await clusterRect.first().click({ force: true });
  await page.waitForTimeout(400);
  const numbers = await page.locator('.story-card__number').allInnerTexts();
  console.log('cluster cards after click:', numbers.join(', '));
}

const nextDisabled = await page.locator('#next').isDisabled();
console.log('next disabled on scene 5:', nextDisabled);

// click next and wait
await page.locator('#next').click();
await page.waitForTimeout(2600);
await page.evaluate(
  () =>
    new Promise((resolve) =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
    ),
);
console.log('url after next:', page.url());
console.log('objects after transition:', await page.locator('.object').count());
await page.screenshot({ path: 'scripts/shots/scene6.png' });

await browser.close();

