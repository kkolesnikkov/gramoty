import { chromium } from 'playwright-core';
const executablePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ executablePath, headless: true });
for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }, { width: 390, height: 844, isMobile: true, hasTouch: true }]) {
  const page = await browser.newPage({ viewport });
  await page.goto('http://127.0.0.1:5350/#/s/8/0', { waitUntil: 'networkidle' });
  await page.waitForTimeout(3400);
  const m = await page.evaluate(() => {
    const card = document.querySelector('.card--big');
    const header = card.querySelector('.card__header');
    const date = card.querySelector('.card__date');
    const close = card.querySelector('.card__close');
    const hs = getComputedStyle(header);
    const dr = date.getBoundingClientRect();
    const cr = close.getBoundingClientRect();
    const innerR = card.querySelector('.card__inner').getBoundingClientRect().right;
    // переполнение контента заголовка за пределы его padding-box?
    const headerOverflow = header.scrollWidth > header.clientWidth + 1;
    return {
      padEnd: hs.paddingInlineEnd,
      gap: Math.round(cr.left - dr.right),
      headerOverflow,
      headerRightPadPx: Math.round(innerR - dr.right),
      vw: window.innerWidth,
    };
  });
  console.log(JSON.stringify(m));
  await page.close();
}
await browser.close();

