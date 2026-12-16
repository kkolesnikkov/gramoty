// Замер карточек веера: размеры, позиции, картинки — база для масштабирования.
const { chromium } = require('playwright-core');
const path = require('path');
const http = require('http');
const fs = require('fs');
const root = path.join(__dirname, '..', 'dist');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml' };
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
  await new Promise((r) => server.listen(4185, r));
  const browser = await chromium.launch();
  for (const vp of [{ w: 1280, h: 800 }, { w: 1280, h: 720 }]) {
    const page = await browser.newPage({ viewport: { width: vp.w, height: vp.h } });
    for (const step of [0, 1, 2, 3, 4]) {
      await page.goto(`http://127.0.0.1:4185/#/s/2/${step}`, { waitUntil: 'networkidle' });
      await page.waitForFunction(() => document.getElementById('loading')?.classList.contains('loading--hidden'), { timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(2200);
      const m = await page.evaluate(() => {
        const cards = [...document.querySelectorAll('.story-card')].map((c) => {
          const r = c.getBoundingClientRect();
          const img = c.querySelector('.story-card__image');
          return {
            top: Math.round(r.top), bottom: Math.round(r.bottom),
            left: Math.round(r.left), right: Math.round(r.right),
            imgH: img ? Math.round(img.getBoundingClientRect().height) : 0,
            imgNat: img && img.naturalWidth ? `${img.naturalWidth}×${img.naturalHeight}` : '-',
          };
        });
        return { vh: innerHeight, vw: innerWidth, cards };
      });
      console.log(`s/2/${step} @${vp.w}×${vp.h}: cards=${m.cards.length} ` + m.cards.map((c, i) => `#${i}[x${c.left}..${c.right} y${c.top}..${c.bottom} img=${c.imgH} ${c.imgNat}]`).join(' '));
      const overflow = m.cards.filter((c) => c.bottom > m.vh || c.top < 0).length;
      console.log(`  viewport ${m.vw}×${m.vh}, карточек за краем: ${overflow}`);
    }
    await page.close();
  }
  await browser.close();
  server.close();
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
