// Решающий тест следа: при dpr>1 буфер канваса больше CSS-области.
// _draw очищает только CSS-пиксельную область (0,0,w,h) буфера.
// Точки, залетевшие при зуме в «хвост» буфера (x>=w или y>=h в device px),
// никогда не стираются → застывшие круги = следы.
const { chromium } = require('playwright-core');
const path = require('path');
const http = require('http');
const fs = require('fs');

// node scripts/diag-trails.cjs [live|local] — по умолчанию live.
const MODE = process.argv[2] === 'local' ? 'local' : 'live';
const BASE = MODE === 'local' ? 'http://127.0.0.1:4181/' : 'https://kkolesnikkov.github.io/gramoty/';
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

(async () => {
  if (server) await new Promise((r) => server.listen(4181, r));
  const browser = await chromium.launch();
  for (const dpr of [1, 1.25, 1.5]) {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: dpr,
    });
    await page.goto(`${BASE}#/s/2/0`, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForFunction(() => document.getElementById('loading')?.classList.contains('loading--hidden'), { timeout: 30000 });
    await page.waitForTimeout(2000);
    // Переход к следующей истории (глоуд-зум), ждём полного успокоения
    await page.click('#next');
    await page.waitForTimeout(6500);
    const res = await page.evaluate(() => {
      const canvas = document.getElementById('people-canvas');
      const ctx = canvas.getContext('2d');
      const bw = canvas.width, bh = canvas.height;
      const cssW = Math.round(bw / window.devicePixelRatio);
      const cssH = Math.round(bh / window.devicePixelRatio);
      const countBand = (x0, y0, w, h) => {
        if (w <= 0 || h <= 0) return 0;
        const img = ctx.getImageData(x0, y0, w, h).data;
        let n = 0;
        for (let i = 3; i < img.length; i += 4) if (img[i] > 0) n++;
        return n;
      };
      return {
        dpr: window.devicePixelRatio,
        buffer: `${bw}×${bh}`,
        cssRegion: `${cssW}×${cssH}`,
        // непустые пиксели в правой полосе буфера (за CSS-областью)
        rightBand: countBand(cssW, 0, bw - cssW, bh),
        // непустые пиксели в нижней полосе буфера
        bottomBand: countBand(0, cssH, bw, bh - cssH),
      };
    });
    console.log(`dpr ${dpr}: buffer=${res.buffer} css=${res.cssRegion} rightBand=${res.rightBand} bottomBand=${res.bottomBand}`);
    await page.close();
  }
  await browser.close();
  if (server) server.close();
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
