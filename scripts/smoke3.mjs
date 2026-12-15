import { chromium } from 'playwright-core';

const executablePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const baseUrl = process.env.BASE_URL || 'http://127.0.0.1:5350/';
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (error) => console.log('[pageerror]', error.message));

// CSS transitions in headless Chromium only advance when frames are produced;
// tick a few animation frames before asserting on computed styles.
const tickFrames = () =>
  page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
      ),
  );

await page.goto(baseUrl, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);

// Sequence of story (last step) → boxplot.
await page.evaluate(() => { window.location.hash = '#/s/2/4'; });
await page.waitForTimeout(1800);
console.log('story url:', page.url());
await page.locator('#next').click();
await page.waitForTimeout(100);
console.log('100ms: canvas classes:', await page.locator('#people-canvas').getAttribute('class'));
console.log('100ms: chrome count:', await page.locator('.chrome-state').count());
const chromeOpacity100 = await page.locator('.chrome-state').first().evaluate((el) => getComputedStyle(el).opacity).catch(() => 'none');
console.log('100ms: new chrome opacity:', chromeOpacity100);
await page.waitForTimeout(800);
console.log('900ms: canvas classes:', await page.locator('#people-canvas').getAttribute('class'));
console.log('900ms: url:', page.url());
await page.waitForTimeout(1100);
console.log('2s: url:', page.url(), 'labels:', await page.locator('.chrome-state text').count());

// Cluster cards: up to three story cards per cluster, Escape clears.
await page.evaluate(() => { window.location.hash = '#/s/6/0'; });
await page.waitForTimeout(1800);
for (const genre of ['иконопись', 'дразнилка', 'загадка', 'календарная запись', 'заговор']) {
  const area = page.locator(`[data-cluster="${genre}"]`);
  await area.first().click({ force: true });
  await page.waitForTimeout(250);
  const cards = await page.locator('.story-card').count();
  const numbers = await page.locator('.story-card__number').allInnerTexts();
  console.log(genre, '→ cards:', cards, '|', numbers.join(', '));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  console.log('   after Escape cards:', await page.locator('.story-card').count());
}

// First gramota: big card sits to the right of the annotation…
await page.evaluate(() => { window.location.hash = '#/s/8/0'; });
await page.waitForTimeout(2600);
await tickFrames();
const cardState7 = await page.evaluate(() => {
  const el = document.querySelector('.card');
  const cs = getComputedStyle(el);
  return { hidden: el.hidden, opacity: cs.opacity, left: el.style.left };
});
console.log('slide 7 card state:', JSON.stringify(cardState7));

// …and "lands" among the towns squares on the next slide.
await page.locator('#next').click();
await page.waitForTimeout(2400);
await tickFrames();
const cardStateAfter = await page.evaluate(() => {
  const el = document.querySelector('.card');
  const cs = getComputedStyle(el);
  return { hidden: el.hidden, opacity: cs.opacity, cssText: el.style.cssText };
});
console.log('after landing card hidden:', cardStateAfter.hidden, '| opacity:', cardStateAfter.opacity, '| css cleared:', cardStateAfter.cssText === '');
console.log('towns squares visible:', await page.locator('.object:visible').count());

// Tooltip on towns squares.
await page.evaluate(() => { window.location.hash = '#/s/9/0'; });
await page.waitForTimeout(1600);
await page.locator('.object:visible').first().hover();
await page.waitForTimeout(250);
console.log('tooltip visible:', await page.locator('#tooltip').isVisible());
console.log('tooltip text:', (await page.locator('#tooltip').innerText()).replace(/\s+/g, ' ').trim());

// Click on a square opens the big card on the right of the annotation.
await page.locator('.object:visible').first().click();
await page.waitForTimeout(350);
const cardStateClick = await page.evaluate(() => {
  const el = document.querySelector('.card');
  return { hidden: el.hidden, left: el.style.left };
});
console.log('square click → card state:', JSON.stringify(cardStateClick));
const header = await page.locator('.card__header').innerText().catch(() => 'n/a');
console.log('square click header:', header.replace(/\s+/g, ' ').trim());
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
console.log('Escape → card hidden:', await page.evaluate(() => document.querySelector('.card').hidden));

await browser.close();

