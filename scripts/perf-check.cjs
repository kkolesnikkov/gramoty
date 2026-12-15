// Перф-проверка: считаем arc-вызовы canvas (точки облака) на каждом слайде.
// До оптимизации статичные слайды рисовали ~3000 точек каждый кадр (60/с),
// после — рисуют только во время анимаций, затем замирают (~0 за окно).
const { chromium } = require('playwright-core');
const path = require('path');
const http = require('http');
const fs = require('fs');

const root = path.join(__dirname, '..', 'dist');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2' };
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
  await new Promise((r) => server.listen(4174, r));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.addInitScript(() => {
    window.__arc = 0;
    const proto = CanvasRenderingContext2D.prototype;
    const orig = proto.arc;
    proto.arc = function (...args) { window.__arc++; return orig.apply(this, args); };
  });
  page.on('pageerror', (e) => console.log('PAGEERROR:', e.message));

  await page.goto('http://127.0.0.1:4174/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);

  const report = [];
  for (let i = 0; i < 60; i++) {
    const enabled = await page.evaluate(() => !document.getElementById('next')?.disabled);
    if (!enabled) break;
    await page.click('#next');
    // Ждём ПОЛНОГО успокоения: переход (до 2с) + плавный зум (~1.7с) +
    // лерп цветов (~1с) + запас на накладные расходы обёртки arc.
    await page.waitForTimeout(7000);
    // Сбрасываем счётчик ТОЛЬКО после успокоения — иначе в замер попадёт
    // сама легитимная анимация перехода.
    await page.evaluate(() => { window.__arc = 0; });
    await page.waitForTimeout(1500); // честное «простойное» окно
    const idle = await page.evaluate(() => window.__arc);
    const scene = await page.evaluate(() => document.body.dataset.scene + ' ' + location.hash);
    report.push({ scene, idleArcs: idle });
  }
  await browser.close();
  server.close();
  for (const r of report) console.log(`${r.scene.padEnd(22)} idle=${String(r.idleArcs).padStart(7)}`);
  const idleTotal = report.reduce((s, r) => s + r.idleArcs, 0);
  const idleSamples = report.length;
  console.log(`\nidle arc-вызовов всего: ${idleTotal} за ${idleSamples} слайд-выборок`);
  // На статичных слайдах допускаем не более пары кадров дожима лерпа,
  // но никак не 3000×фпс. Порог: 9000 за выборку (~3 кадра по 3000).
  if (report.some((r) => r.idleArcs > 9000)) { console.log('FAIL: слайд продолжает перерисовываться в простое'); process.exit(1); }
  console.log('OK: в простое облако не перерисовывается');
  process.exit(0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
