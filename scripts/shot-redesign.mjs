import { chromium } from 'playwright-core';
const executablePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(3600);
const dom = await page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const line1 = q('.intro-hero__line--1');
  const line2 = q('.intro-hero__line--2');
  const img = q('.intro-hero__figure img');
  return {
    prevHidden: getComputedStyle(q('.nav-button--prev')).display === 'none',
    nextBg: getComputedStyle(q('.nav-button--next')).backgroundColor,
    nextColor: getComputedStyle(q('.nav-button--next')).color,
    bodyScene: document.body.dataset.scene,
    titleFont: getComputedStyle(line1).fontFamily.split(',')[0],
    stroke: getComputedStyle(line1).webkitTextStrokeWidth,
    imgLoaded: img && img.complete && img.naturalWidth > 0,
    line1Rect: line1.getBoundingClientRect().toJSON(),
    line2Rect: line2.getBoundingClientRect().toJSON(),
    subtitleRect: q('.intro-hero__subtitle').getBoundingClientRect().toJSON(),
    noteRect: q('.intro-hero__note').getBoundingClientRect().toJSON(),
    figureRect: q('.intro-hero__figure').getBoundingClientRect().toJSON(),
    captionRect: q('.intro-hero__caption').getBoundingClientRect().toJSON(),
  };
});
console.log('DOM:', JSON.stringify(dom));
await page.screenshot({ path: 'scripts/shots/intro-calib.png' });
await browser.close();
