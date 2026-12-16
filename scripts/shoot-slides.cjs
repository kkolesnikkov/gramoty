// Снимает указанные слайды с живого сайта в виде PNG.
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');

const BASE = 'https://kkolesnikkov.github.io/gramoty/';
// Слайды можно передать аргументами: node scripts/shoot-slides.cjs 12/0 5/0
const SLIDES = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ['1/1', '5/0', '10/0', '11/1'];
const outDir = path.join(__dirname, '..', 'скриншоты');
fs.mkdirSync(outDir, { recursive: true });

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const made = [];
  for (const slide of SLIDES) {
    const url = `${BASE}#/s/${slide}`;
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
    // Ждём конца экрана загрузки и успокоения анимаций
    await page.waitForFunction(
      () => document.getElementById('loading')?.classList.contains('loading--hidden'),
      { timeout: 30000 },
    );
    await page.waitForTimeout(2800);
    const file = path.join(outDir, `slide-s${slide.replace('/', '-')}.png`);
    await page.screenshot({ path: file });
    const ok = fs.existsSync(file) && fs.statSync(file).size > 10000;
    console.log(`${ok ? 'OK ' : '?? '} ${url} -> ${path.basename(file)} (${fs.statSync(file).size} bytes)`);
    made.push({ url, file, ok });
  }
  await browser.close();
  if (made.some((m) => !m.ok)) process.exit(1);
  console.log('ALL DONE');
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
