import { chromium } from 'playwright-core';
const executablePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
await page.goto('http://localhost:4173/#/s/11/0', { waitUntil: 'networkidle' });
await page.waitForTimeout(4200);
const info = await page.evaluate(() => {
  const dots = [...document.querySelectorAll('#objects-layer .object')].filter((o) => o.style.display !== 'none');
  // точные границы столбцов через xScale: start_i = 1025+25i
  const bounds = [];
  for (let i = 0; i < 19; i += 1) {
    const s = 1025 + i * 25;
    bounds.push([568 + ((s - 1000) / 500) * 842, 568 + ((s + 25 - 1000) / 500) * 842]);
  }
  const counts = new Array(19).fill(0);
  const unmatched = [];
  for (const o of dots) {
    const m = new DOMMatrix(getComputedStyle(o).transform);
    const cx = m.e;
    const idx = bounds.findIndex(([a, b]) => cx >= a && cx < b);
    if (idx >= 0) counts[idx] += 1;
    else unmatched.push(Math.round(cx));
  }
  return { dotCount: dots.length, counts, unmatchedCount: unmatched.length, unmatchedSample: unmatched.slice(0, 10) };
});
console.log(JSON.stringify(info));
console.log('expected: [4,11,20,55,120,187,234,58,45,52,68,56,72,114,105,78,23,3,3]');
await browser.close();
