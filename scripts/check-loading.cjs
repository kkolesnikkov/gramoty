// Проверяет геометрию экрана загрузки: высота символа = 1/3 вьюпорта,
// бар по ширине символа, на середине загрузки символ проявлен частично.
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
  await new Promise((r) => server.listen(4179, r));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const client = await page.context().newCDPSession(page);
  await client.send('Network.enable');
  await client.send('Network.emulateNetworkConditions', {
    offline: false, latency: 60, downloadThroughput: 900 * 1024, uploadThroughput: 500 * 1024,
  });
  await page.goto('http://127.0.0.1:4179/', { waitUntil: 'commit' });
  await page.waitForTimeout(900);
  const mid = await page.evaluate(() => {
    const glyph = document.querySelector('.loading__glyph');
    const bar = document.querySelector('.loading__bar');
    const fill = document.getElementById('loading-bar-fill');
    const clip = document.getElementById('loading-clip-rect');
    const g = glyph.getBoundingClientRect();
    const b = bar.getBoundingClientRect();
    return {
      vh: innerHeight,
      glyphH: Math.round(g.height),
      glyphW: Math.round(g.width),
      barW: Math.round(b.width),
      clipW: clip?.style.width,
      fillW: fill?.style.width,
    };
  });
  await page.waitForTimeout(4000);
  const end = await page.evaluate(() => {
    const clip = document.getElementById('loading-clip-rect');
    const fill = document.getElementById('loading-bar-fill');
    const hidden = document.getElementById('loading')?.classList.contains('loading--hidden');
    return { clipW: clip?.style.width, fillW: fill?.style.width, hidden };
  });
  await browser.close();
  server.close();
  console.log('MID :', JSON.stringify(mid));
  console.log('END :', JSON.stringify(end));
  const targetH = Math.round(mid.vh / 3);
  const barMatches = Math.abs(mid.glyphW - mid.barW) <= 2;
  const partial = parseFloat(mid.clipW) > 0 && parseFloat(mid.clipW) < 101.63;
  console.log(`height 1/3: ${mid.glyphH}/${targetH} | bar=glyph: ${barMatches} | partial reveal: ${partial}`);
  if (Math.abs(mid.glyphH - targetH) > 6 || !barMatches || !partial || !end.hidden || parseFloat(end.fillW) !== 100) {
    console.log('FAIL'); process.exit(1);
  }
  console.log('OK');
  process.exit(0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
