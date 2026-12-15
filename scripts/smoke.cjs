// Смоук-тест: грузим собранный сайт, кликаем по слайдам, проверяем ошибки.
const { chromium } = require('playwright-core');
const path = require('path');
const http = require('http');
const fs = require('fs');

const root = path.join(__dirname, '..', 'dist');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2' };

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(root, p);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'content-type': mime[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

(async () => {
  await new Promise((r) => server.listen(4173, r));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + '\n' + (e.stack || '')));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);

  const loadingHidden = await page.evaluate(() => document.getElementById('loading')?.classList.contains('loading--hidden'));
  const sceneId = await page.evaluate(() => document.body.dataset.scene);

  // Прокликаем вперёд, пока кнопка активна (доходим до финала)
  for (let i = 0; i < 60; i++) {
    const enabled = await page.evaluate(() => !document.getElementById('next')?.disabled);
    if (!enabled) break;
    await page.click('#next');
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(1200);

  // Двигаем мышь над сценой (тултип)
  await page.mouse.move(640, 400);
  await page.mouse.move(660, 420, { steps: 5 });

  const state = await page.evaluate(() => ({
    scene: document.body.dataset.scene,
    hash: location.hash,
    objects: document.querySelectorAll('#objects-layer .object').length,
  }));

  // Перезагрузка должна вернуть на первый слайд
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const afterReload = await page.evaluate(() => ({
    scene: document.body.dataset.scene,
    hash: location.hash,
  }));

  // Глубинная ссылка при обычном заходе (не reload) продолжает работать
  await page.goto('http://127.0.0.1:4173/#/s/4/0', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const deepLink = await page.evaluate(() => ({
    scene: document.body.dataset.scene,
    hash: location.hash,
  }));

  await browser.close();
  server.close();
  console.log(JSON.stringify({ loadingHidden, firstScene: sceneId, afterClicks: state, afterReload, deepLink, errors }, null, 2));
  const fail =
    errors.length > 0 ||
    afterReload.scene !== 'intro' ||
    deepLink.scene !== 'genres-boxplot';
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
