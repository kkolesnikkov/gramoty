// Диагностика «другого компьютера»: матрица вьюпортов × DPR против живого сайта.
// Мерием: пересечения карточек, грудки точек у краёв, ghosting на канвасе.
const { chromium } = require('playwright-core');
const path = require('path');
const http = require('http');
const fs = require('fs');

// node scripts/diag-matrix.cjs [live|local] — по умолчанию live.
const MODE = process.argv[2] === 'local' ? 'local' : 'live';
const BASE = MODE === 'local' ? 'http://127.0.0.1:4183/' : 'https://kkolesnikkov.github.io/gramoty/';
const root = path.join(__dirname, '..', 'dist');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.otf': 'font/otf' };
let server = null;
if (MODE === 'local') {
  server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
    if (p.endsWith('/')) p += 'index.html';
    fs.readFile(path.join(root, p), (err, data) => {
      if (err) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'content-type': mime[path.extname(p)] || 'application/octet-stream' });
      res.end(data);
    });
  });
}
const MATRIX = [
  { name: 'ноут 125% (1536×864)', w: 1536, h: 864, dpr: 1.25 },
  { name: 'ноут 150% (1280×720)', w: 1280, h: 720, dpr: 1.5 },
  { name: 'старый ноут (1366×768)', w: 1366, h: 768, dpr: 1 },
  { name: 'маленькое окно (1024×640)', w: 1024, h: 640, dpr: 1 },
];
const SLIDES = ['2/1', '3/0', '6/0', '7/0', '8/0'];

(async () => {
  if (server) await new Promise((r) => server.listen(4183, r));
  const browser = await chromium.launch();
  for (const cfg of MATRIX) {
    const page = await browser.newPage({
      viewport: { width: cfg.w, height: cfg.h },
      deviceScaleFactor: cfg.dpr,
    });
    const report = {};
    for (const slide of SLIDES) {
      await page.goto(`${BASE}#/s/${slide}`, { waitUntil: 'networkidle', timeout: 60000 });
      await page.waitForFunction(
        () => document.getElementById('loading')?.classList.contains('loading--hidden'),
        { timeout: 30000 },
      ).catch(() => {});
      await page.waitForTimeout(3000);

      const m = await page.evaluate(() => {
        const cards = [...document.querySelectorAll('.story-card')]
          .map((el) => { const r = el.getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, rt: r.right }; });
        let cardOverlaps = 0;
        for (let i = 0; i < cards.length; i++)
          for (let j = i + 1; j < cards.length; j++) {
            const a = cards[i], b = cards[j];
            const ox = Math.min(a.rt, b.rt) - Math.max(a.l, b.l);
            const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
            if (ox > 2 && oy > 2) cardOverlaps++;
          }
        const dots = [...document.querySelectorAll('#objects-layer .object')]
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.width > 0);
        const bottomPile = dots.filter((r) => r.bottom > innerHeight - 4).length;
        const topPile = dots.filter((r) => r.top < 30).length;
        const canvas = document.getElementById('people-canvas');
        const canvasInfo = canvas ? {
          bufferW: canvas.width, cssW: Math.round(canvas.getBoundingClientRect().width),
          dpr: window.devicePixelRatio,
        } : null;
        return { scene: document.body.dataset.scene, cards: cards.length, cardOverlaps, dots: dots.length, bottomPile, topPile, canvasInfo };
      });
      report[slide] = m;
    }
    // Ghosting-тест: слайд 2/0 → 2/1, ждём успокоения, два снимка буфера канваса.
    await page.goto(`${BASE}#/s/2/0`, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(2500);
    await page.click('#next');
    await page.waitForTimeout(6000);
    const ghost = await page.evaluate(() => {
      const canvas = document.getElementById('people-canvas');
      if (!canvas) return null;
      const s1 = canvas.toDataURL();
      return new Promise((res) => setTimeout(() => res({ s1, s2: canvas.toDataURL() }), 400));
    });
    const ghosting = ghost ? ghost.s1 !== ghost.s2 : null;
    await page.close();
    console.log(`\n=== ${cfg.name} (dpr ${cfg.dpr}) ===`);
    for (const [slide, m] of Object.entries(report)) {
      console.log(`s/${slide} [${m.scene}]: cards=${m.cards} overlaps=${m.cardOverlaps} dots=${m.dots} bottomPile=${m.bottomPile} topPile=${m.topPile} canvas=${m.canvasInfo ? `buf ${m.canvasInfo.bufferW}px vs css ${m.canvasInfo.cssW}px ×${m.canvasInfo.dpr}` : '-'}`);
    }
    console.log(`ghosting после перехода: ${ghosting === null ? 'n/a' : ghosting ? 'ДА — следы!' : 'нет'}`);
  }
  await browser.close();
  if (server) server.close();
  console.log('MATRIX DONE');
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
