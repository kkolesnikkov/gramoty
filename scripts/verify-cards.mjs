import { chromium } from 'playwright-core';
const executablePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://127.0.0.1:5350/', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
const tick = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

// Пётр и Марена — длинные переводы
await page.evaluate(() => { window.location.hash = '#/s/2/2'; });
await page.waitForTimeout(3400);
await tick();
const petr = await page.evaluate(async () => {
  const texts = await (await fetch(new URL('data/texts.json', document.baseURI))).json();
  const cards = [...document.querySelectorAll('.story-card')].map((el) => {
    const title = el.querySelector('.story-card__title');
    const num = el.dataset.doc;
    const full = (texts[num]?.[1] || '').replace(/<[^>]*>/g, '').trim();
    const r = el.getBoundingClientRect();
    return {
      doc: num,
      textComplete: title.textContent.trim() === full,
      scrollable: title.scrollHeight > title.clientHeight + 1,
      clientH: title.clientHeight,
      scrollH: title.scrollHeight,
      rect: { l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) },
    };
  });
  const overlaps = [];
  for (let i = 0; i < cards.length; i++) {
    for (let j = i + 1; j < cards.length; j++) {
      const a = cards[i].rect, b = cards[j].rect;
      const ox = Math.min(a.l + a.w, b.l + b.w) - Math.max(a.l, b.l);
      const oy = Math.min(a.t + a.h, b.t + b.h) - Math.max(a.t, b.t);
      if (ox > 0 && oy > 0) overlaps.push([i, j]);
    }
  }
  return { cards, overlaps };
});
for (const c of petr.cards) {
  console.log(`№ ${c.doc}: текст полон=${c.textComplete}, скролл=${c.scrollable} (${c.scrollH}px контента в ${c.clientH}px окне)`);
}
console.log('наложения карточек:', JSON.stringify(petr.overlaps));

// Скролл реально работает: прокручиваем заголовок и проверяем scrollTop
const scrolled = await page.evaluate(() => {
  const title = document.querySelector('.story-card__title');
  const before = title.scrollTop;
  title.scrollTop = 60;
  return { before, after: title.scrollTop };
});
console.log('скролл заголовка работает:', scrolled.before, '→', scrolled.after);

// Онфим: короткий перевод 203 — без скролла
await page.evaluate(() => { window.location.hash = '#/s/2/0'; });
await page.waitForTimeout(2200);
await tick();
const onfim = await page.evaluate(() =>
  [...document.querySelectorAll('.story-card')].map((el) => {
    const t = el.querySelector('.story-card__title');
    return { doc: el.dataset.doc, scrollable: t.scrollHeight > t.clientHeight + 1 };
  }),
);
console.log('Онфим (скролл только где длинно):', JSON.stringify(onfim));
await page.screenshot({ path: 'scripts/shots/story-petr.png' });
await browser.close();

