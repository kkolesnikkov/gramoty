// Решающий тест DPR-фикса: рендер слайда при dpr 1 и dpr 1.5 должен
// совпадать (после приведения к одному размеру) с точностью до сглаживания.
// До фикса при dpr 1.5 облако было сжато в левый верхний угол — огромная разница.
const { chromium } = require('playwright-core');
const path = require('path');
const http = require('http');
const fs = require('fs');
const root = path.join(__dirname, '..', 'dist');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
  if (p.endsWith('/')) p += 'index.html';
  fs.readFile(path.join(root, p), (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': mime[path.extname(p)] || 'application/octet-stream' });
    res.end(data);
  });
});

(async () => {
  await new Promise((r) => server.listen(4182, r));
  const browser = await chromium.launch();
  for (const [tag, dpr] of [['d1', 1], ['d15', 1.5]]) {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: dpr,
    });
    await page.goto('http://127.0.0.1:4182/#/s/2/1', { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForFunction(
      () => document.getElementById('loading')?.classList.contains('loading--hidden'),
      { timeout: 30000 },
    );
    await page.waitForTimeout(6500);
    const canvas = await page.locator('#people-canvas');
    const box = await canvas.boundingBox();
    await page.screenshot({
      path: path.join(__dirname, '..', `dpr-${tag}.png`),
      clip: box,
    });
    await page.close();
  }
  await browser.close();
  server.close();
  console.log('screenshots saved: dpr-d1.png, dpr-d15.png');
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
