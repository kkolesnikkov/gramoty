// Проверка слайда 3/0 (Ругались): карточки растянуты от аннотации до низа,
// вторая карточка-заметка под основной, без пересечений и без открытия карточек.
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
  await new Promise((r) => server.listen(4186, r));
  const browser = await chromium.launch();
  let ok = true;
  for (const vp of [{ w: 1280, h: 800 }, { w: 1536, h: 864 }]) {
    const page = await browser.newPage({ viewport: { width: vp.w, height: vp.h } });
    await page.goto('http://127.0.0.1:4186/#/s/3/0', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.getElementById('loading')?.classList.contains('loading--hidden'), { timeout: 30000 });
    await page.waitForTimeout(2500);
    const m = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.story-card--gallery')].map((c) => {
        const r = c.getBoundingClientRect();
        const img = c.querySelector('.story-card__image');
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), imgH: img ? Math.round(img.getBoundingClientRect().height) : 0 };
      });
      const notesCard = document.querySelector('.copy-content--notes');
      const mainCopy = document.querySelector('.copy-content:not(.copy-content--notes)');
      const notes = document.querySelectorAll('.copy-note').length;
      const nr = notesCard?.getBoundingClientRect();
      const mc = mainCopy?.getBoundingClientRect();
      return {
        cards, notes, vh: innerHeight,
        notesCard: nr ? { top: Math.round(nr.top), bottom: Math.round(nr.bottom), left: Math.round(nr.left), right: Math.round(nr.right) } : null,
        mainCopy: mc ? { top: Math.round(mc.top), bottom: Math.round(mc.bottom), left: Math.round(mc.left) } : null,
        notesBelowMain: nr && mc ? nr.top >= mc.bottom - 2 : false,
      };
    });
    // Клик по карточке не открывает большую
    if (m.cards.length) { await page.click('.story-card--gallery'); await page.waitForTimeout(350); }
    const bigCard = await page.evaluate(() => { const el = document.querySelector('.card'); return el ? !el.hidden : false; });
    // Геометрия: 2 колонки × 2 ряда; ряд 0 от --topbar-h (42), ряд 1 до низа (vh-16),
    // ряды идут вплотную с отступом GAP 24; обе карточки колонки одной ширины.
    const sorted = [...m.cards].sort((a, b) => a.top - b.top || a.left - b.left);
    const row0 = sorted.filter((c) => c.top < m.vh / 2);
    const row1 = sorted.filter((c) => c.top >= m.vh / 2);
    const approx = (a, b, tol) => Math.abs(a - b) <= tol;
    const fit =
      m.cards.length === 4 &&
      row0.length === 2 && row1.length === 2 &&
      row0.every((c) => approx(c.top, 42, 4)) &&
      row1.every((c) => approx(c.bottom, m.vh - 16, 6)) &&
      row0.every((c) => approx(c.bottom, row1[0].top - 24, 8)) &&
      approx(row0[0].right - row0[0].left, row1[0].right - row1[0].left, 4) &&
      m.cards.every((c) => c.imgH > 40);
    let overlaps = 0;
    const rects = [...m.cards, m.notesCard, m.mainCopy].filter(Boolean);
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        if (Math.min(a.right ?? 0, b.right ?? 0) - Math.max(a.left, b.left) > 2 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) overlaps++;
      }
    const good = m.notes === 4 && m.notesBelowMain && fit && overlaps === 0 && !bigCard;
    if (!good) ok = false;
    console.log(`${good ? 'OK  ' : 'FAIL'} @${vp.w}×${vp.h}: cards=${m.cards.length} notes=${m.notes} notesBelowMain=${m.notesBelowMain} bigCardOpen=${bigCard} overlaps=${overlaps}`);
    console.log('   cards:', JSON.stringify(m.cards));
    console.log('   mainCopy:', JSON.stringify(m.mainCopy), 'notes:', JSON.stringify(m.notesCard));
    await page.close();
  }
  await browser.close();
  server.close();
  if (!ok) process.exit(1);
  console.log('SLIDE 3/0 OK');
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
