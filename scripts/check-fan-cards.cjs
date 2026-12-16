// Проверка слайдов /2/0-/2/4: полные карточки (оригинал+перевод+мета),
// клик НЕ открывает большую карточку поверх, пересечений карточек нет.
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
  await new Promise((r) => server.listen(4184, r));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const fails = [];
  for (let step = 0; step < 5; step += 1) {
    await page.goto(`http://127.0.0.1:4184/#/s/2/${step}`, { waitUntil: 'networkidle' });
    await page.waitForFunction(
      () => document.getElementById('loading')?.classList.contains('loading--hidden'),
      { timeout: 30000 },
    );
    await page.waitForTimeout(2500);
    const m = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.story-card')];
      const full = cards.map((c) => ({
        ancient: !!c.querySelector('.story-card__ancient'),
        translation: !!c.querySelector('.story-card__translation'),
        meta: !!c.querySelector('.story-card__meta'),
        link: !!c.querySelector('.story-card__link'),
      }));
      const rects = cards.map((c) => c.getBoundingClientRect());
      let overlaps = 0;
      for (let i = 0; i < rects.length; i++)
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i], b = rects[j];
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) overlaps++;
        }
      const clickable = cards.filter((c) => c.getAttribute('role') === 'button').length;
      return { cards: cards.length, full, overlaps, clickable };
    });
    // Клик по первой карточке: большая карточка не должна появиться
    if (m.cards > 0) {
      await page.click('.story-card');
      await page.waitForTimeout(400);
    }
    const bigCard = await page.evaluate(() => {
      const el = document.querySelector('.card');
      return el ? !el.hidden : false;
    });
    const ok =
      m.cards > 0 &&
      m.full.every((f) => f.ancient && f.translation && f.meta && f.link) &&
      m.overlaps === 0 && m.clickable === 0 && !bigCard;
    if (!ok) fails.push(`2/${step}: ${JSON.stringify({ ...m, bigCard })}`);
    console.log(`s/2/${step}: cards=${m.cards} full=${m.full.every((f) => f.ancient && f.translation && f.meta)} overlaps=${m.overlaps} clickable=${m.clickable} bigCardOpen=${bigCard} -> ${ok ? 'OK' : 'FAIL'}`);
  }
  await browser.close();
  server.close();
  if (fails.length) { console.log('FAILS:', fails.join(' | ')); process.exit(1); }
  console.log('ALL FAN SLIDES OK');
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
