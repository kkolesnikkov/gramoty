import './style.css';
import './card.css';
import { gsap } from 'gsap';
import {
  resolveImageUrls,
  prefersReducedMotion,
  seededRandom,
  stripTags,
  plainTextOrPlaceholder,
} from './utils.js';
import { loadCoreData, loadTexts, loadNames } from './data.js';
import { StoryEngine } from './engine.js';
import { CopyPanel } from './copy-panel.js';
import { StoryUI } from './ui.js';
import { bindKeyboard, bindSwipe } from './controls.js';
import { buildBoxplotLayout, buildYearLine1300 } from './boxplot-layout.js';
import { buildTwoClusterLayout, buildMergedCloudLayout } from './two-cluster-layout.js';
import { buildTownsLayout } from './towns-layout.js';
import { buildDatesLayout } from './dates-layout.js';
import { buildRareScene } from './rare-layout.js';
import { cardComponent } from './card.js';
import { PeopleCanvas } from './people-canvas.js';

/* ── Bootstrap ──────────────────────────────────────── */
const app = document.getElementById('app');
const stageEl = document.getElementById('stage');
const svg = document.getElementById('scene');
const objectsLayer = document.getElementById('objects-layer');
const chromeLayer = document.getElementById('chrome-layer');
const copyEl = document.getElementById('copy');
const prevButton = document.getElementById('prev');
const nextButton = document.getElementById('next');
const progressEl = document.getElementById('progress');
const loadingEl = document.getElementById('loading');
const loadingClipRect = document.getElementById('loading-clip-rect');
const loadingBarFill = document.getElementById('loading-bar-fill');
const peopleCanvasEl = document.getElementById('people-canvas');

let coreData = null;
let textsData = null;
let engine = null;
let copyPanel = null;
let ui = null;
let card = null;
let peopleCanvas = null;
let isInitialised = false;
let legendEl = null;
let introFigureEl = null; // hero первого слайда
let finaleImageEl = null; // итоговое изображение последнего слайда
const tooltipEl = document.getElementById('tooltip');

function showLegend(items) {
  hideLegend();
  legendEl = document.createElement('div');
  legendEl.className = 'legend';
  legendEl.setAttribute('aria-hidden', 'true');
  for (const item of items) {
    const row = document.createElement('span');
    row.className = 'legend-item';
    const dot = document.createElement('span');
    dot.className = 'legend-dot';
    dot.style.background = item.color;
    const label = document.createElement('span');
    label.textContent = item.label;
    row.append(dot, label);
    legendEl.appendChild(row);
  }
  stageEl.appendChild(legendEl);
}
function hideLegend() { legendEl?.remove(); legendEl = null; }

let peopleHideTimer = null;
let goldHighlightTimer = null;
let storyCardEls = [];

/* ── progress of the loading screen ─────────────────── */
const LOADING_GLYPH_WIDTH = 101.63; // glyph width in viewBox units
function setLoadProgress(progress) {
  const p = Math.min(1, Math.max(0, progress));
  // The symbol appears left to right: clip rectangle grows in width.
  if (loadingClipRect) {
    loadingClipRect.style.width = `${(LOADING_GLYPH_WIDTH * p).toFixed(2)}px`;
  }
  if (loadingBarFill) {
    loadingBarFill.style.width = `${(p * 100).toFixed(1)}%`;
  }
}

/** Детерминированная перетасовка Фишера—Йетса: одинаковый seed → одинаковый набор точек на соседних слайдах. */
function shuffledPool(size, seed) {
  const rand = seededRandom(seed);
  const pool = Array.from({ length: size }, (_, i) => i);
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool;
}

function clearStoryCards() {
  if (storyCardsObserver) {
    storyCardsObserver.disconnect();
    storyCardsObserver = null;
  }
  for (const el of storyCardEls) el.remove();
  storyCardEls = [];
  document.removeEventListener('click', handleOutsideCardClick, true);
}
let storyCardsObserver = null;

// Клик мимо карточек кластера закрывает их и снимает подсветку кластера.
function handleOutsideCardClick(event) {
  const target = event.target;
  if (target instanceof Element && target.closest('.story-card, [data-cluster]')) return;
  clearStoryCards();
  document.querySelectorAll('.is-cluster-dim').forEach((node) => {
    node.classList.remove('is-cluster-dim');
  });
  document.querySelectorAll('[data-cluster][data-active]').forEach((node) => {
    node.removeAttribute('data-active');
  });
}

function renderStoryCards(docs, stage, targetPoint, opts = {}) {
  clearStoryCards();
  if (!docs?.length) return;
  const compact = opts.mode === 'cluster';
  const gallery = opts.mode === 'gallery';
  if (!compact && !gallery && !targetPoint) return;
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  const mobile = width < 640;
  // Веер (слайды «Люди»): отдельная раскладка с автоподгоном масштаба.
  const isFan = !gallery && !compact && !mobile;

  const list = gallery ? docs.slice() : mobile ? docs.slice(0, 2) : docs.slice();

  const cardW = gallery
    ? width >= 900
      ? Math.min(420, Math.floor((width - 576) / 2))
      : Math.min(300, Math.floor((width - 72) / 2))
    : mobile
      ? Math.min(width - 28, 340)
      : compact
        ? Math.min(
            318,
            Math.floor((width - 48 - (list.length - 1) * 24) / Math.max(1, list.length)),
          )
        : Math.min(
            560,
            Math.floor(width * 0.42),
            list.length > 1
              ? (width - 24 - (list.length - 1) * 24) / list.length
              : width - 24,
          );
  // Высоты карточек соответствуют размерам прорисей в CSS (окошко-под-прорись),
  // поэтому карточки раскладываются колонками: одинаковый отступ 24px между
  // карточками по горизонтали и вертикали, независимо от их фактической высоты.
  const GAP = 24;
  // Высоты карточек под полное содержимое: прорись + шапка + оригинал +
  // перевод + метаданные (веерные карточки — легче).
  const mobileCardH = 285;
  const cardH = gallery ? 375 : compact ? 368 : 620;

  // Описание колонок для каждого режима.
  let columnCount = 2;
  let anchorY = 44;
  let anchorCenter = false; // 'top' — колонки растут вниз от anchorY;
  // 'center' — колонка центрируется по вертикали (веер вокруг точки героев).
  const columnX = [];
  if (gallery) {
    columnCount = 2;
    anchorY = width >= 900 ? 110 : 44;
    const x0 =
      width >= 900
        ? 520
        : Math.max(12, Math.round((width - (cardW * 2 + GAP)) / 2));
    for (let c = 0; c < columnCount; c += 1) {
      columnX[c] = x0 + c * (cardW + GAP);
    }
  } else if (compact) {
    // Фиксированное место: слева ровно под аннотацией; колонок — 2,
    // а для категорий из 5 грамот — 3. Позиция не зависит от кластера.
    const copyRect = copyEl?.getBoundingClientRect();
    const stageRect = stageEl.getBoundingClientRect();
    anchorY = Math.max(
      56,
      copyRect ? Math.round(copyRect.bottom - stageRect.top) + 16 : 284,
    );
    // Карточки стали крупнее (×1,5), поэтому выстраиваем их в один ряд
    // по числу грамот: ширина карточки сама подстраивается под экран.
    columnCount = Math.max(1, list.length);
    for (let c = 0; c < columnCount; c += 1) {
      columnX[c] = 24 + c * (cardW + GAP);
    }
  } else if (mobile) {
    columnCount = 1;
    anchorY = 44;
    columnX[0] = Math.max(12, (width - cardW) / 2);
  } else {
    // Веер: до 4 колонок — по одной карточке в ряд; ряд центрируется
    // на подсвеченной точке (зум приводит точку к центру экрана).
    columnCount = list.length;
    anchorCenter = true;
    anchorY = targetPoint.y;
    const totalW = columnCount * cardW + (columnCount - 1) * GAP;
    const startX = Math.max(
      12,
      Math.min((width - totalW) / 2, targetPoint.x - totalW / 2),
    );
    for (let c = 0; c < columnCount; c += 1) {
      columnX[c] = startX + c * (cardW + GAP);
    }
  }

  // 1. Сначала раскладываем прямоугольники карточек по оценке высоты…
  //    Колонки укладываются строго последовательно — клампы тут запрещены:
  //    Math.min мог поставить строку 2 ВЫШЕ строки 1 (взаимное наложение).
  const rects = [];
  {
    const rowH = mobile ? mobileCardH : cardH;
    const columnNextY = new Array(columnCount).fill(anchorY);
    for (let index = 0; index < list.length; index += 1) {
      const col = index % columnCount;
      const top = Math.max(56, columnNextY[col]);
      rects.push({ left: columnX[col], top, w: cardW, h: rowH });
      columnNextY[col] = top + rowH + GAP;
    }
  }

  // 2. Затем создаём DOM.
  const holders = new Array(list.length).fill(null);
  list.forEach((docId, index) => {
    const doc = coreData?.documentsById?.get(docId);
    if (!doc) return;
    const holder = document.createElement('div');
    holder.className = gallery
      ? 'story-card story-card--gallery'
      : compact
        ? 'story-card story-card--compact'
        : 'story-card story-card--fan';
    holder.dataset.doc = docId;

    Object.assign(holder.style, {
      left: `${rects[index].left}px`,
      top: `${rects[index].top}px`,
      width: `${cardW}px`,
      animationDelay: `${index * 70}ms`,
    });

    const urls = resolveImageUrls(doc);
    const img = document.createElement('img');
    img.className = 'story-card__image';
    // Eager: карточка уже в зоне видимости, а раскладка колонок зависит
    // от высоты прориси — ленивая загрузка ломала пересборку сетки.
    img.loading = 'eager';
    img.decoding = 'async';
    img.alt = `Изображение грамоты № ${doc.number}`;
    // Прорись недоступна → блок с изображением просто не появляется.
    const tryImage = (i) => {
      if (i >= urls.length) {
        img.remove();
        return;
      }
      img.onerror = () => tryImage(i + 1);
      img.src = urls[i];
    };

    if (urls.length) tryImage(0);
    else img.remove();

    const number = document.createElement('span');
    number.className = 'story-card__number';
    number.textContent = `№ ${doc.number}`;
    const date = document.createElement('span');
    date.className = 'story-card__date';
    date.textContent = doc.date;
    const head = document.createElement('div');
    head.className = 'story-card__head';
    head.append(number, date);
    holder.append(img, head);

    const link = document.createElement('a');
    link.className = 'story-card__link';
    link.href = doc.link;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Открыть на gramoty.ru';

    // Полная карточка на всех слайдах (веер историй, галерея, кластеры):
    // оригинальный текст, перевод, датировки и сохранность.
    // Клик по карточке ничего не открывает поверх — вся информация уже здесь.
    const docTexts = textsData?.[docId];
    const ancient = stripTags(docTexts?.[0] || '');
    const translation =
      typeof docTexts?.[1] === 'string' ? stripTags(docTexts[1].trim()) : '';

    const ancientBlock = document.createElement('div');
    ancientBlock.className = 'story-card__ancient';
    ancientBlock.textContent = plainTextOrPlaceholder(
      ancient,
      'Текст не сохранился',
    );

    const translationBlock = document.createElement('div');
    translationBlock.className = 'story-card__translation';
    translationBlock.textContent =
      translation.length > 2 ? translation : stripTags(doc.summary || '');

    const meta = document.createElement('div');
    meta.className = 'story-card__meta';
    const metaParts = [
      ['Жанр', doc.genres?.length ? doc.genres.join(', ') : doc.genre],
      ['Раскоп', doc.excavation],
      ['Город', doc.town],
      ['Сохранность', doc.state],
    ].filter(([, v]) => v);
    for (const [label, value] of metaParts) {
      const item = document.createElement('span');
      item.className = 'story-card__meta-item';
      const name = document.createElement('b');
      name.textContent = `${label}:`;
      item.append(name, ` ${value}`);
      meta.append(item);
    }

    holder.append(ancientBlock, translationBlock, meta, link);
    holder.setAttribute(
      'aria-label',
      `Грамота № ${doc.number}, ${doc.town}, ${doc.date}`,
    );

    stage.appendChild(holder);
    storyCardEls.push(holder);
    holders[index] = holder;
  });

  if (compact) {
    // Карточки кластера закрываются кликом вне любой из них
    // (клики по самим карточкам и по кластерам не считаются «вне»).
    document.addEventListener('click', handleOutsideCardClick, true);
  }

  // 3. После вставки: фактические высоты (окошки-под-прорись и переводы) —
  //    каждая колонка перекладывается заново, отступ между карточками
  //    всегда ровно GAP. Прориси грузятся асинхронно и меняют высоту
  //    карточек — раскладка пересобирается после загрузки каждой из них.
  const lastTops = rects.map((r) => r.top);
  const lastLefts = rects.map((r) => r.left);
  const lastWidths = rects.map((r) => r.w);
  let fanScale = 1;
  const relayout = () => {
    const measured = rects.map((r, i) => ({
      left: r.left,
      w: r.w,
      h: holders[i]?.offsetHeight || r.h,
    }));

    if (isFan) {
      // Веер: ряд карточек по числу грамот, центр — на подсвеченной точке.
      // Если карточки не влезают по высоте — вся группа плавно масштабируется.
      const maxH = Math.max(1, ...measured.map((m) => m.h));
      fanScale = Math.max(0.4, Math.min(1, (height - 24) / maxH));
      const vw = cardW * fanScale;
      const n = measured.length;
      const totalW = n * vw + (n - 1) * GAP;
      const startX = Math.max(
        12,
        Math.min((width - totalW) / 2, targetPoint.x - totalW / 2),
      );
      measured.forEach((m, i) => {
        // Ширина бокса остаётся дизайн-шириной — визуально сжимает transform;
        // vw нужен только для расстановки колонок.
        m.left = startX + i * (vw + GAP);
        m.top = Math.max(12, anchorY - (m.h * fanScale) / 2);
        const el = holders[i];
        if (el) el.style.transform = fanScale < 1 ? `scale(${fanScale.toFixed(3)})` : '';
      });
    } else {
      for (let c = 0; c < columnCount; c += 1) {
        const indices = measured
          .map((_, i) => i)
          .filter((i) => i % columnCount === c);
        // Нечётное число карточек: последняя колонка может остаться пустой.
        if (!indices.length) continue;
        let y = anchorY;
        if (anchorCenter) {
          const total =
            indices.reduce((sum, i) => sum + measured[i].h, 0) +
            GAP * Math.max(0, indices.length - 1);
          y = Math.max(56, anchorY - total / 2);
        }
        // Колонка собирается строго с отступом GAP; если она вылезает за
        // нижний край — вся колонка сдвигается вверх (зазоры не меняются).
        const shift = (delta) => {
          for (const i of indices) measured[i].top += delta;
        };
        for (const i of indices) {
          measured[i].top = y;
          y = measured[i].top + measured[i].h + GAP;
        }
        const last = indices[indices.length - 1];
        const overflow =
          measured[last].top + measured[last].h - (height - 16);
        if (overflow > 0) shift(-overflow);
        const first = indices[0];
        if (measured[first].top < 56) shift(56 - measured[first].top);
      }
    }
    measured.forEach((r, i) => {
      const el = holders[i];
      if (!el) return;
      if (r.left !== lastLefts[i]) {
        el.style.left = `${r.left}px`;
        lastLefts[i] = r.left;
      }
      if (r.w !== lastWidths[i]) {
        el.style.width = `${r.w}px`;
        lastWidths[i] = r.w;
      }
      if (r.top !== lastTops[i]) {
        el.style.top = `${r.top}px`;
        lastTops[i] = r.top;
      }
    });
  };
  relayout();
  // Пересчёт после готовности шрифтов: метрики текста меняют высоты карточек.
  document.fonts?.ready?.then(() => relayout()).catch(() => {});
  document.fonts?.addEventListener?.('loadingdone', relayout);
  // ResizeObserver: любая смена высоты карточки (медленная сеть, шрифт,
  // другой масштаб экрана) триггерит пересборку — без лимита «90 кадров».
  if (storyCardsObserver) storyCardsObserver.disconnect();
  storyCardsObserver = new ResizeObserver(() => relayout());
  for (const el of holders) if (el) storyCardsObserver.observe(el);
  for (const holder of holders) {
    holder
      ?.querySelectorAll('.story-card__image')
      .forEach((img) => img.addEventListener('load', relayout));
  }
}

function showPeopleCloud() {
  if (peopleHideTimer) {
    clearTimeout(peopleHideTimer);
    peopleHideTimer = null;
  }
  peopleCanvasEl?.classList.remove('people-canvas--out');
  peopleCanvasEl?.classList.add('people-canvas--visible');
  peopleCanvas?.setActive(true);
}

function hidePeopleCloud() {
  if (peopleHideTimer) {
    clearTimeout(peopleHideTimer);
    peopleHideTimer = null;
  }
  peopleCanvasEl?.classList.remove('people-canvas--out');
  peopleCanvasEl?.classList.remove('people-canvas--visible');
  peopleCanvas?.setActive(false);
  peopleCanvas?.destroy();
}

function slidePeopleCloudOut() {
  if (!peopleCanvasEl) return;
  if (peopleHideTimer) clearTimeout(peopleHideTimer);
  peopleCanvasEl.classList.add('people-canvas--out');
  peopleHideTimer = setTimeout(() => {
    peopleCanvasEl.classList.remove('people-canvas--visible');
    peopleCanvasEl.classList.remove('people-canvas--out');
    peopleHideTimer = null;
    peopleCanvas?.setActive(false);
    peopleCanvas?.destroy();
  }, 620);
}

/* ── intro hero: слайд 0 по макету (1440×810, cqw/cqh) ── */
let introHeroTl = null;

function buildIntroHero() {
  const hero = document.createElement('section');
  hero.className = 'intro-hero';

  const h1 = document.createElement('h1');
  h1.className = 'visually-hidden';
  h1.textContent = 'Грамотку пришли тайно';

  const title = document.createElement('div');
  title.className = 'intro-hero__title';
  title.setAttribute('aria-hidden', 'true');
  const line1 = document.createElement('span');
  line1.className = 'intro-hero__line intro-hero__line--1';
  line1.textContent = 'ГРАМОТКУ';
  const line2 = document.createElement('span');
  line2.className = 'intro-hero__line intro-hero__line--2';
  line2.textContent = 'ПРИШЛИ ТАИНО';
  title.append(line1, line2);

  const subtitle = document.createElement('p');
  subtitle.className = 'intro-hero__subtitle';
  subtitle.append('как общались', document.createElement('br'), 'в Древнем Новгороде');

  const note = document.createElement('p');
  note.className = 'intro-hero__note';
  note.append(
    'Проект посвящен анализу корпуса древнерусских берестяных грамот, который представлен на сайте ',
  );
  const noteLink = document.createElement('a');
  noteLink.href = 'https://gramoty.ru';
  noteLink.target = '_blank';
  noteLink.rel = 'noopener noreferrer';
  noteLink.textContent = 'gramoty.ru';
  note.append(noteLink);

  const figure = document.createElement('figure');
  figure.className = 'intro-hero__figure';
  const img = document.createElement('img');
  img.src = import.meta.env.BASE_URL + 'img/cover.png';
  img.alt =
    'Прорись берестяной грамоты № 24 — берестяная полоса с текстом древнерусскими буквами';
  img.decoding = 'async';
  const caption = document.createElement('figcaption');
  caption.className = 'intro-hero__caption';
  const captionLink = document.createElement('a');
  captionLink.href = 'https://gramoty.ru/birchbark/document/show/novgorod/24/';
  captionLink.target = '_blank';
  captionLink.rel = 'noopener noreferrer';
  captionLink.textContent = 'Грамота №24. Новгород. 1400–1410';
  caption.append(captionLink);
  figure.append(img, caption);

  hero.append(h1, title, subtitle, note, figure);
  return hero;
}

function playIntroHeroIn(hero) {
  const line1 = hero.querySelector('.intro-hero__line--1');
  const line2 = hero.querySelector('.intro-hero__line--2');
  const figure = hero.querySelector('.intro-hero__figure');
  const soft = [
    hero.querySelector('.intro-hero__subtitle'),
    hero.querySelector('.intro-hero__note'),
  ];
  if (prefersReducedMotion()) {
    gsap.set([line1, line2, figure, ...soft], { opacity: 1, x: 0, y: 0 });
    return;
  }
  gsap.set(line1, { opacity: 0, yPercent: -130 });
  gsap.set(line2, { opacity: 0, xPercent: 130 });
  gsap.set(figure, { opacity: 0, yPercent: 18 });
  gsap.set(soft, { opacity: 0 });
  introHeroTl = gsap
    .timeline({ onComplete: () => { introHeroTl = null; } })
    .to(line1, { opacity: 1, yPercent: 0, duration: 0.55, ease: 'power3.out' }, 0.05)
    .to(line2, { opacity: 1, xPercent: 0, duration: 0.55, ease: 'power3.out' }, 0.2)
    .to(figure, { opacity: 1, yPercent: 0, duration: 0.6, ease: 'power2.out' }, 0.35)
    .to(soft, { opacity: 1, duration: 0.5, ease: 'power2.out', stagger: 0.1 }, 0.5);
}

function showIntroHero() {
  hideIntroHero(false);
  const hero = buildIntroHero();
  stageEl.appendChild(hero);
  introFigureEl = hero;
  playIntroHeroIn(hero);
}

function hideIntroHero(animate = true) {
  const hero = introFigureEl;
  introFigureEl = null;
  if (!hero) return;
  if (introHeroTl) {
    introHeroTl.kill();
    introHeroTl = null;
  }
  if (!animate || prefersReducedMotion()) {
    hero.remove();
    return;
  }
  hero.classList.add('intro-hero--out');
  const line1 = hero.querySelector('.intro-hero__line--1');
  const line2 = hero.querySelector('.intro-hero__line--2');
  const img = hero.querySelector('.intro-hero__figure img');
  const caption = hero.querySelector('.intro-hero__caption');
  const soft = [
    hero.querySelector('.intro-hero__subtitle'),
    hero.querySelector('.intro-hero__note'),
  ];
  gsap
    .timeline({ onComplete: () => hero.remove() })
    .to(line1, { xPercent: -130, opacity: 0, duration: 0.5, ease: 'power2.in' }, 0)
    .to(line2, { yPercent: 130, opacity: 0, duration: 0.5, ease: 'power2.in' }, 0)
    .to(img, { yPercent: 60, opacity: 0, duration: 0.5, ease: 'power2.in' }, 0)
    .to(soft, { opacity: 0, duration: 0.35, ease: 'power2.in' }, 0)
    .to(caption, { opacity: 0, duration: 0.35, ease: 'power2.in' }, 0);
}

/* ── finale image: 202.png на 2/3 экрана ────────────── */
function showFinaleImage() {
  hideFinaleImage();
  const wrap = document.createElement('figure');
  wrap.className = 'finale-image';
  const img = document.createElement('img');
  img.src = import.meta.env.BASE_URL + 'img/202.png';
  img.alt = 'Итоговая визуализация проекта';
  img.decoding = 'async';
  wrap.appendChild(img);
  stageEl.appendChild(wrap);
  finaleImageEl = wrap;
}

function hideFinaleImage() {
  finaleImageEl?.remove();
  finaleImageEl = null;
}

/* ── tooltip for document squares ───────────────────── */
function hideTooltip() {
  if (!tooltipEl) return;
  tooltipEl.hidden = true;
  tooltipEl.classList.remove('tooltip--visible');
  tooltipEl.replaceChildren();
}

function showTooltipForDoc(doc, x, y) {
  if (!tooltipEl || !doc) return;
  const genre = doc.genres?.length ? doc.genres.join(', ') : doc.genre || '';
  const summary = doc.summary
    ? doc.summary.length > 64
      ? `${doc.summary.slice(0, 63)}…`
      : doc.summary
    : '';
  const title = document.createElement('strong');
  title.textContent = `№ ${doc.number} · ${doc.date}`;
  const line = document.createElement('span');
  line.className = 'tooltip__line';
  line.textContent = [genre, summary].filter(Boolean).join(' — ');
  tooltipEl.replaceChildren(title, line);
  tooltipEl.hidden = false;
  const above = y > 130;
  tooltipEl.style.left = `${Math.max(80, Math.min(stageEl.clientWidth - 80, x))}px`;
  tooltipEl.style.top = `${above ? y - 12 : y + 24}px`;
  tooltipEl.style.transform = above
    ? 'translate(-50%, -100%)'
    : 'translate(-50%, 0)';
  tooltipEl.classList.add('tooltip--visible');
}

function bindObjectTooltip() {
  if (!objectsLayer) return;
  const docFromEvent = (event) => {
    const group = event.target?.closest?.('.object');
    if (!group || group.style.display === 'none') return null;
    return coreData?.documentsById?.get(group.dataset.id) || null;
  };

  // Позиция тултипа обновляется не чаще одного раза на кадр: pointermove
  // больше не делает принудительный layout на каждое движение мыши.
  let tooltipFrame = null;
  const pending = { x: 0, y: 0, doc: null };

  const flushTooltip = () => {
    tooltipFrame = null;
    const doc = pending.doc;
    if (!doc) {
      hideTooltip();
      return;
    }
    const rect = stageEl.getBoundingClientRect();
    showTooltipForDoc(doc, pending.x - rect.left, pending.y - rect.top);
  };
  const scheduleTooltip = (event) => {
    pending.x = event.clientX;
    pending.y = event.clientY;
    pending.doc = docFromEvent(event);
    if (tooltipFrame === null) {
      tooltipFrame = requestAnimationFrame(flushTooltip);
    }
  };

  objectsLayer.addEventListener('pointerover', (event) => {
    if (event.pointerType === 'touch') return;
    scheduleTooltip(event);
  });
  objectsLayer.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    scheduleTooltip(event);
  });
  objectsLayer.addEventListener('pointerout', (event) => {
    const group = event.target?.closest?.('.object');
    if (group && !group.contains(event.relatedTarget)) {
      pending.doc = null;
      if (tooltipFrame !== null) {
        cancelAnimationFrame(tooltipFrame);
        tooltipFrame = null;
      }
      hideTooltip();
    }
  });
  objectsLayer.addEventListener('click', (event) => {
    const group = event.target?.closest?.('.object');
    if (!group || group.style.display === 'none') return;
    const docId = group.dataset.id;
    if (!docId || !coreData?.documentsById?.has(docId)) return;
    openCard(docId, { focus: true });
  });
}

/* ── card helpers: placement + уход карточки №1 влево ── */
let landingTweens = [];
let firstGramotaTimer = null;
let firstGramotaFx = [];
let firstGramotaHighlighted = false;

function cancelCardExit() {
  for (const tween of landingTweens) tween.kill();
  landingTweens = [];
  const el = card?.element;
  if (!el) return;
  el.classList.remove('card--landing');
  gsap.set(el, { clearProps: 'all' });
  const inner = el.querySelector('.card__inner');
  if (inner) gsap.set(inner, { clearProps: 'opacity' });
}

function openCard(docId, { focus = false } = {}) {
  if (!card) return;
  cancelCardExit();
  card.setDoc(docId);
  card.setMode('big', { focus });
  const el = card.element;
  const width = stageEl.clientWidth;
  const placement = copyEl?.dataset?.placement || 'left';
  if (width < 900) {
    el.style.left = '10px';
    el.style.top = '46px';
    el.style.maxHeight = '48vh';
  } else if (placement === 'left') {
    // Annotation sits on the left — keep the readable card on the right.
    el.style.left = `${Math.min(width - 500, 520)}px`;
    el.style.top = '80px';
    el.style.maxHeight = '';
  } else {
    el.style.left = '20px';
    el.style.top = '60px';
    el.style.maxHeight = '';
  }
}

/** Карточка №1 уходит влево при переходе к слайду городов — как аннотация. */
function slideOutFirstGramotaCard() {
  const el = card?.element;
  if (!el || !card.isVisible()) {
    card?.hide();
    return;
  }
  if (prefersReducedMotion()) {
    card.hide();
    return;
  }
  const rect = el.getBoundingClientRect();
  // Отключаем CSS-transition карточки: gsap анимирует transform каждый кадр,
  // а transition на transform добавляет лаг и дёргает анимацию под конец.
  el.style.transition = 'none';
  landingTweens.push(
    gsap.to(el, {
      x: -(rect.left + rect.width + 80),
      duration: 0.6,
      ease: 'power2.in',
      onComplete: () => {
        landingTweens = [];
        card.hide();
        gsap.set(el, { clearProps: 'all' });
      },
    }),
  );
}

async function init() {
  try {
    loadingEl?.classList.remove('loading--hidden');

    // Все три запроса идут параллельно — экономит два round-trip на старте.
    // Прогресс: 9 файлов данных, символ проявляется слева направо.
    let loadedFiles = 0;
    const onProgress = () => {
      loadedFiles += 1;
      setLoadProgress(loadedFiles / 9);
    };
    const [core, texts, names] = await Promise.all([
      loadCoreData(onProgress),
      loadTexts(onProgress),
      loadNames(onProgress),
    ]);
    setLoadProgress(1);
    coreData = core;
    textsData = texts;

    copyPanel = new CopyPanel(copyEl);

    card = cardComponent({ data: coreData, texts });
    card.mount(stageEl);

    peopleCanvas = new PeopleCanvas({ canvas: peopleCanvasEl, engine: null });

    const scenes = buildScenes({ coreData, texts, copyPanel, card, names });

    engine = new StoryEngine({
      scenes,
      data: coreData,
      svg,
      objectsLayer,
      chromeLayer,
      copyPanel,
      onChange: (info) => {
        hideTooltip();
        document.body.dataset.scene = info.state?.scene?.id || '';
        if (info.state) {
          ui?.update(info);
          updateHash(info);
        }
      },
    });
    // Set viewport dimensions — fallback to window height
    const rect = stageEl.getBoundingClientRect();
    const vw = rect.width || window.innerWidth;
    const vh = rect.height || window.innerHeight || 900;
    engine.setViewport({
      mode: 'desktop',
      width: vw,
      height: vh,
    });

    ui = new StoryUI({
      engine,
      progressElement: progressEl,
      prevButton,
      nextButton,
      groupLabels: {
        intro: 'Интро',
        persons: 'Персоны',
        genres: 'Жанры',
        towns: 'Города и даты',
        finale: 'Итоги',
      },
      onNavigate: (index) => {
        if (engine) engine.goTo(index);
      },
    });

    /* ── controls ──────────────────────────────────── */
    bindKeyboard({
      onNext: () => { if (engine) engine.goTo(engine.currentIndex + 1); },
      onPrev: () => { if (engine) engine.goTo(engine.currentIndex - 1); },
      onEscape: () => {
        card?.hide();
        clearStoryCards();
        document.querySelectorAll('.is-cluster-dim').forEach((node) => {
          node.classList.remove('is-cluster-dim');
        });
      },
    });

    bindSwipe({
      element: stageEl,
      onNext: () => { if (engine) engine.goTo(engine.currentIndex + 1); },
      onPrev: () => { if (engine) engine.goTo(engine.currentIndex - 1); },
    });

    bindObjectTooltip();

    /* ── launch ────────────────────────────────────── */
    let startIndex = parseHash(window.location.hash) || 0;
    if (isPageReload()) {
      // Обновление страницы всегда возвращает к началу истории;
      // хеш из адресной строки при этом убираем.
      startIndex = 0;
      if (window.location.hash) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    }
    engine.start(startIndex);

    isInitialised = true;
    loadingEl?.classList.add('loading--hidden');

  } catch (error) {
    console.error('Init failed:', error);
    if (loadingEl) {
      loadingEl.innerHTML = `<span>Ошибка загрузки: ${error.message}</span>`;
    }
  }
}

/* ── Hash routing ────────────────────────────────── */
function parseHash(hash) {
  if (!hash) return null;
  const match = hash.match(/^#\/s\/(\d+)\/(\d+)/);
  if (!match) return null;
  if (!engine) return null;
  return engine.routeToIndex(parseInt(match[1]), parseInt(match[2]));
}

/** true, если страница открылась перезагрузкой (F5), а не переходом по ссылке. */
function isPageReload() {
  try {
    const nav = performance.getEntriesByType?.('navigation')?.[0];
    if (nav) return nav.type === 'reload';
    // Запасной путь для старых браузеров: TYPE_RELOAD === 1.
    return performance.navigation?.type === 1;
  } catch {
    return false;
  }
}

function updateHash(info) {
  const hash = engine?.getHash(info.index);
  if (hash !== window.location.hash) {
    window.history.replaceState({ step: info.index }, '', hash);
  }
}

window.addEventListener('hashchange', () => {
  if (!isInitialised) return;
  const idx = parseHash(window.location.hash);
  if (idx !== null && idx !== engine?.currentIndex) {
    engine?.goTo(idx);
  }
});

/* ── viewport resize ────────────────────────────────── */
let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    engine?.refreshInstant();
  }, 300);
});

/* ── Build scenes ──────────────────────────────────── */
function buildScenes({ coreData, texts, copyPanel, card, names }) {
  function makePersonCopy(label, bodyText) {
    return {
      title: label,
      body: bodyText || '',
      placement: 'right',
    };
  }

  const scenes = [];

  /* ═══════════════════════ 0. INTRO ═══════════════════════ */
  scenes.push({
    id: 'intro',
    group: 'intro',
    groupLabel: 'Интро',
    layout: () => ({}),
    transition: { duration: 0.8 },
    enter: () => { hidePeopleCloud(); showIntroHero(); },
    exit: () => { hideIntroHero(); },
  });

  /* ═══════════════════════ 1. POPULATION ═══════════════════════ */
  scenes.push({
    id: 'persons-population',
    group: 'persons',
    groupLabel: 'Персоны',
    steps: [
      {
        copy: {
          title: 'Люди в грамотах',
          body: [
            'В период с XI по XVI век население Великого Новгорода увеличилось примерно с 15 тысяч человек до 30 тысяч.',
            'Из 30 тысяч в грамотах упоминается по меньшей мере 1762 человека, и в теории это значение может доходить до 2500.',
          ],
          placement: 'right',
        },
        layout: () => ({}),
        enter: () => {
          showPeopleCloud();
          peopleCanvas?.generateOnce(3000);
          peopleCanvas?.revealAll(1000);
          // 1762 упомянутых человека — тот же набор точек, что и на следующем
          // слайде (одинаковый seed перетасовки).
          const indices = new Set(shuffledPool(3000, 20241215).slice(0, 1762));
          const goldDelay = prefersReducedMotion() ? 250 : 1100;
          if (goldHighlightTimer) clearTimeout(goldHighlightTimer);
          goldHighlightTimer = setTimeout(() => {
            peopleCanvas?.highlightGold(indices);
            showLegend([{ color: 'var(--gold)', label: 'Упомянуты в грамотах' }]);
            goldHighlightTimer = null;
          }, goldDelay);
        },
        exit: (ctx) => {
          if (goldHighlightTimer) {
            clearTimeout(goldHighlightTimer);
            goldHighlightTimer = null;
          }
          hideLegend();
          // Внутри блока персон облако и его подсветка сохраняются:
          // следующий слайд сам переключит цвет точек.
          if (ctx.nextState?.group !== 'persons') slidePeopleCloudOut();
        },
      },
      {
        copy: {
          body: [
            'Больше чем каждую третью грамоту писал мужчина, 480 из 1308 грамот. Каждая же 31-я грамота, 42 из 1308, написана женщиной.',
            'Грамоты — это не просто какие-то исторические источники, это то, на чём простые люди писали письма и сообщения: в большинстве из них раскрывается как жизнь обычных людей того времени в целом, так и глубоко личные истории.',
            'Некоторые люди оказываются упомянуты даже в нескольких грамотах.',
          ],
          placement: 'right',
        },
        layout: () => ({}),
        enter: () => {
          showPeopleCloud();
          peopleCanvas?.generateOnce(3000);
          // Те же 1762 точки (тот же seed перетасовки). Ровно 480 мужчин,
          // 42 женщины, остальные упомянутые — серые (пол не указан).
          const chosenArr = shuffledPool(3000, 20241215).slice(0, 1762);
          const maleIds = new Set(chosenArr.slice(0, 480));
          const femaleIds = new Set(chosenArr.slice(480, 480 + 42));
          const grayIds = new Set(chosenArr.slice(480 + 42));
          const chosenIndices = new Set(chosenArr);
          peopleCanvas?.setGenderColors(maleIds, femaleIds, chosenIndices, grayIds);
          showLegend([
            { color: 'var(--male)', label: 'Мужчины' },
            { color: 'var(--female)', label: 'Женщины' },
          ]);
        },
        exit: (ctx) => {
          hideLegend();
          // Внутри блока персон облако сохраняется: подсветка сменится
          // на следующем слайде без сброса.
          if (ctx.nextState?.group !== 'persons') slidePeopleCloudOut();
        },
      },
    ],
  });

  /* ═══════════════════════ 2. STORIES ═══════════════════════ */
  scenes.push({
    id: 'persons-stories',
    group: 'persons',
    steps: (() => {
      const storyDefs = [
        {
          name: 'Онфим',
          docs: ['201', '202', '203', '206'],
          points: 1,
          text: 'Большая часть корпуса одного — тетради новгородского мальчика Онфима. В его грамотах мы видим, как он учится писать, учит склады (то есть слоги) и рисует забавные рисунки. Вероятно, Онфим просто обронил или потерял свои грамоты скопом, но теперь о нём знает множество людей.',
        },
        {
          name: 'Борис и Настасья',
          docs: ['043', '049'],
          points: 2,
          text: 'Новгородцы, муж и жена, их объединяет две грамоты, между которыми прошло около 20 лет. За это время у них много чего произошло, и мы это видим по грамотам.',
        },
        {
          name: 'Пётр и Марена',
          docs: ['794', '849', '854'],
          points: 2,
          text: 'Эти герои тоже муж и жена, они упоминаются в наиболее объёмной группе грамот. В основном это указания по ведению быта или наказы друг другу.',
        },
        {
          name: 'От Ефрема к Исухии',
          docs: ['605'],
          points: 2,
          text: 'Трогательное письмо одного монаха другому, в котором он упрекает того в том, что он зря разгневался.',
        },
        {
          name: 'От Прокши к Нечаю',
          docs: ['1189'],
          points: 2,
          text: 'Немногословная грамота, очевидно свидетельствует о недовольстве автора.',
        },
      ];

      // Предвычисляем seed для каждой истории, чтобы точки были соседними
      const storySeeds = [20241216, 20241217, 20241218, 20241219, 20241220];

      return storyDefs.map((s, si) => {
        const seed = storySeeds[si];
        return {
          copy: makePersonCopy(s.name, s.text),
          layout: (ctx) => {
            // Зум: смещаем viewBox так, чтобы точки были в центре
            if (s.points < 2) return {};
            return {};
          },
          enter: () => {
            showPeopleCloud();
            peopleCanvas?.generateOnce(3000);

            // Первая точка — по seed истории; вторая — ближайшая соседка.
            const indices = new Set();
            const pool = shuffledPool(3000, seed + si * 7);
            const first = pool[0];
            indices.add(first);

            if (s.points >= 2) {
              const ppl = peopleCanvas?.people;
              if (ppl && ppl[first]) {
                const dists = [];
                for (let j = 0; j < ppl.length; j++) {
                  if (j === first) continue;
                  const dist =
                    (ppl[j].x - ppl[first].x) ** 2 +
                    (ppl[j].y - ppl[first].y) ** 2;
                  dists.push({ idx: j, dist });
                }
                dists.sort((a, b) => a.dist - b.dist);
                // Избегаем слияния точек: расстояние > 0.0085 в нормализованных.
                let chosen = -1;
                for (const cand of dists) {
                  if (cand.dist > 0.00008) {
                    chosen = cand.idx;
                    break;
                  }
                }
                if (chosen === -1 && dists.length > 0) chosen = dists[0].idx;
                if (chosen >= 0) indices.add(chosen);
              }
            }
            // Только главные точки подсвечены — без золотой подложки.
            peopleCanvas?.highlightOrange(indices, true);
            // Позиции с учётом целевого зума highlightOrange.
            const positions =
              peopleCanvas?.getHighlightScreenPositions?.() || [];
            if (positions.length) renderStoryCards(s.docs, stageEl, positions[0]);
          },
          exit: (ctx) => {
            clearStoryCards();
            // Между историями зум и подсветка сохраняются: следующая история
            // сама перенаправит зум и перекрасит главные точки.
            if (ctx.nextState?.group !== 'persons') slidePeopleCloudOut();
          },
        };
      });
    })(),
    // Переходы между историями — неспешные (вдвое дольше базовой секунды):
    // зум сохраняется, подсветка плавно перетекает к новым героям.
    transition: { duration: 2.0 },
    enter: () => {
      showPeopleCloud();
      peopleCanvas?.generateOnce(3000);
    },
    exit: (ctx) => {
      clearStoryCards();
      if (ctx.nextState?.group !== 'persons') slidePeopleCloudOut();
    },
  });

  /* ═══════════════════════ 3. PERSONS: SWEARING ═══════════════════════ */
  scenes.push({
    id: 'persons-swearing',
    group: 'persons',
    groupLabel: 'Персоны',
    copy: {
      title: 'В Древнем Новгороде тоже ругались',
      body: 'Раньше существовал миф о том, что русский мат берёт свои корни в монгольском влиянии, но находки новгородских грамот это опровергают.',
      placement: 'left',
    },
    layout: () => ({}),
    enter: () => {
      showPeopleCloud();
      peopleCanvas?.generateOnce(3000);
      // Облако возвращается на общий план нейтральным фоном,
      // а главные героини слайда — четыре грамоты с крепким словцом.
      peopleCanvas?.resetMode();
      renderStoryCards(['330', 'St_R_35', '531', '1082'], stageEl, null, {
        mode: 'gallery',
      });
    },
    exit: (ctx) => {
      clearStoryCards();
      if (ctx.nextState?.group !== 'persons') slidePeopleCloudOut();
    },
  });

  /* ═══════════════════════ 4. GENRES: BOXPLOT ═══════════════════════ */
  scenes.push({
    id: 'genres-boxplot',
    group: 'genres',
    groupLabel: 'Жанры',
    copy: {
      title: 'Основные жанры',
      body: 'Корпус грамот разделяется на жанры. Большинство из них равномерно распределяется по таймлайну, но некоторые локализуются только в раннем или только в позднем периоде.',
      placement: 'left',
    },
    layout: (ctx) => {
      const { layout } = buildBoxplotLayout(ctx);
      return layout;
    },
    chrome: (ctx) => {
      const { chrome } = buildBoxplotLayout(ctx);
      return chrome;
    },
    enter: () => { hidePeopleCloud(); },
    // chrome: 'instant' нужен на ОБЕИХ сценах боксплота — тогда 3/0 ↔ 4/0
    // подменяют график мгновенно, без мигания (вход из облаков — с фейдом).
    transition: { duration: 0.95, delay: 0.65, chrome: 'instant' },
  });

  /* ═══════════════════════ 5. GENRES: AFTER 1300 ═══════════════════════ */
  scenes.push({
    id: 'genres-after1300',
    group: 'genres',
    copy: {
      body: [
        'Позднее 1300 года практически не встречаются религиозные тексты: литургические тексты, поминания, а также некоторые формы делового письма: владельческая и хозяйственная надписи. С другой стороны, после 1300 года распространяются особые шаблонные формы: завещания, челобитные и судебные записи.',
        'Дело в том, что с течением времени в любом обществе изменяется бюрократический аппарат, появляются новые письменные формальные жанры. Более традиционные же религиозные тексты могут отходить на второй план.',
      ],
      placement: 'left',
    },
    layout: (ctx) => {
      const { layout } = buildBoxplotLayout(ctx);
      // Dim non-highlighted genres
      const genreGroups = ctx.meta.genreGroups;
      const highlightGenres = new Set([
        ...(genreGroups.yellow || []),
        ...(genreGroups.green || []),
        ...(genreGroups.blue || []),
      ]);
      for (const [id, state] of Object.entries(layout)) {
        const genre = id.split('::')[1];
        if (genre && !highlightGenres.has(genre)) {
          state.opacity = 0.08;
        }
      }
      return layout;
    },
    chrome: (ctx) => {
      const { chrome } = buildBoxplotLayout(ctx, { dimUngrouped: true });
      const line = buildYearLine1300(ctx);
      if (line) chrome.push(line);
      return chrome;
    },
    // Chrome мгновенно подменяется: тот же график на том же месте,
    // только приглушается — без «дёрганья» между 4/0 и 5/0.
    transition: { duration: 0.7, chrome: 'instant' },
  });

  /* ═══════════════════════ 6. GENRES: RARE ═══════════════════════ */
  const rareClusterHandlers = {
    // Карточки всегда в одном и том же месте: слева ровно под аннотацией.
    onCluster: (docIds) =>
      renderStoryCards(docIds, stageEl, null, { mode: 'cluster' }),
    onClusterClear: () => clearStoryCards(),
  };
  scenes.push({
    id: 'genres-rare',
    group: 'genres',
    copy: {
      title: 'Редкие жанры',
      body: [
        'Это были жанры грамот, представленные полнее всего, но существуют и жанры с небольшим количеством примеров. Чтобы посмотреть грамоты, нажмите на кластер. Некоторые из них могут быть особенно интересными и даже забавными. А какие-то совсем похожи на то, как мы общаемся сейчас.',
        {
          image: {
            src: 'card-images/gramota-46-drawing.gif',
            alt: 'Прорись берестяной грамоты №46 — полоска бересты с прорезями',
            caption: 'Грамота №46 — прорись бересты с прорезями (Новгород, 1320–1340)',
          },
        },
        '«Невежда написал, пустомеля сказал, а кто это прочитал (читает), тот …»',
      ],
      placement: 'left',
      hint: 'Нажмите на кластер — грамоты появятся слева под аннотацией. Повторный клик скрывает их.',
    },
    layout: (ctx) => {
      const { layout } = buildRareScene(ctx, rareClusterHandlers);
      return layout;
    },
    chrome: (ctx) => {
      const { chrome } = buildRareScene(ctx, rareClusterHandlers);
      return chrome;
    },
    exit: () => {
      card?.hide();
      clearStoryCards();
      document.querySelectorAll('.is-cluster-dim').forEach((node) => {
        node.classList.remove('is-cluster-dim');
      });
    },
  });

  /* ═══════════════════════ 7. GENRES: TWO CLUSTERS ═══════════════════════ */
  scenes.push({
    id: 'genres-two-clusters',
    group: 'genres',
    copy: {
      title: 'Частные письма',
      body: 'Почти половина грамот — это частные письма. В них описываются детали бытовой повседневной жизни: хозяйственные, семейные, денежные и так далее.',
      placement: 'left',
    },
    layout: (ctx) => {
      const { layout } = buildTwoClusterLayout(ctx);
      return layout;
    },
    chrome: (ctx) => {
      const { chrome } = buildTwoClusterLayout(ctx);
      return chrome;
    },
    // Легенда на этом слайде не нужна: подписи стоят под облаками.
  });

  /* ═══════════════════════ 8. FIRST GRAMOTA ═══════════════════════ */
  scenes.push({
    id: 'towns-first-gramota',
    group: 'towns',
    groupLabel: 'Города и даты',
    copy: {
      title: 'Первая грамота',
      body: [
        'Первая берестяная грамота средневековой Руси была найдена 26 июля 1951 года в Великом Новгороде.',
        'Характер почвы в Великом Новгороде способствует сохранению предметов в нём, в частности грамот. Поэтому большая часть корпуса составляет именно новгородские берестяные грамоты.',
      ],
      placement: 'left',
    },
    layout: (ctx) => {
      // Облака сливаются в одно; точка №1 подсвечивается отдельно,
      // через полсекунды после formation облака.
      const { layout: merged } = buildMergedCloudLayout(ctx, {
        highlightFirst: firstGramotaHighlighted,
      });
      return merged;
    },
    enter: () => {
      peopleCanvasEl?.classList.remove('people-canvas--visible');
      firstGramotaHighlighted = false;
      if (firstGramotaTimer) clearTimeout(firstGramotaTimer);
      // Полсекунды на сформировавшееся облако — затем подсветка точки №1
      // и появление карточки.
      firstGramotaTimer = setTimeout(() => {
        firstGramotaTimer = null;
        firstGramotaHighlighted = true;
        const node = engine?.nodes?.get('001');
        if (node) {
          if (prefersReducedMotion()) {
            gsap.set(node.rect, { scaleX: 21, scaleY: 21, fill: '#e47200' });
            gsap.set(node.node, { opacity: 1 });
          } else {
            firstGramotaFx.push(
              gsap.to(node.rect, {
                scaleX: 21,
                scaleY: 21,
                duration: 0.5,
                ease: 'power2.out',
              }),
              gsap.to(node.rect, { fill: '#e47200', duration: 0.5 }),
              gsap.to(node.node, { opacity: 1, duration: 0.5 }),
            );
          }
        }
        openCard('001');
      }, 500);
    },
    exit: (ctx) => {
      if (firstGramotaTimer) {
        clearTimeout(firstGramotaTimer);
        firstGramotaTimer = null;
      }
      for (const tween of firstGramotaFx) tween.kill();
      firstGramotaFx = [];
      firstGramotaHighlighted = false;
      if (ctx.nextState?.scene?.id === 'towns-chart' && card?.isVisible()) {
        slideOutFirstGramotaCard();
      } else {
        cancelCardExit();
        card?.hide();
      }
    },
  });

  /* ═══════════════════════ 9. TOWNS OVERVIEW ═══════════════════════ */
  scenes.push({
    id: 'towns-chart',
    group: 'towns',
    copy: {
      title: 'Сколько всего и откуда',
      body: `1308 грамот найдено на данный момент.
Каждой грамоте присвоен свой номер, нумеруются грамоты в последовательности их археологического обнаружения.
Новгородская археологическая экспедиция существует с 1932 года.`,
      placement: 'left',
    },
    layout: (ctx) => {
      const { layout } = buildTownsLayout(ctx, { showLabels: false });
      return layout;
    },
    chrome: (ctx) => {
      const { chrome } = buildTownsLayout(ctx, { showLabels: false });
      return chrome;
    },
  });

  /* ═══════════════════════ 10. TOWNS WITH LABELS ═══════════════════════ */
  scenes.push({
    id: 'towns-non-novgorod',
    group: 'towns',
    copy: {
      body: 'Новгород — не единственное место, где были найдены грамоты. В Старой Руссе, Торжке, Смоленске и других городах тоже есть находки, но они составляют около одной десятой (9%) от всего корпуса.',
      placement: 'left',
    },
    layout: (ctx) => {
      const { layout } = buildTownsLayout(ctx, { showLabels: true });
      return layout;
    },
    chrome: (ctx) => {
      const { chrome } = buildTownsLayout(ctx, { showLabels: true });
      return chrome;
    },
    exit: () => { hideLegend(); },
  });

  /* ═══════════════════════ 11. DATES ═══════════════════════ */
  scenes.push({
    id: 'dates-histogram',
    group: 'towns',
    steps: [
      {
        copy: {
          title: 'Датировки',
          body: 'Дошедшие до нас грамоты относятся к периоду с XI века по XV. Датирование грамот проводится на основании нескольких факторов. Учитывается археологический слой, в котором найдена грамота, внешний вид грамоты, характер письма, а также анализ языковых особенностей текста. В середине XV века береста выходит из употребления.',
          placement: 'left',
        },
        layout: (ctx) => {
          const { layout } = buildDatesLayout(ctx);
          return layout;
        },
        chrome: (ctx) => {
          const { chrome } = buildDatesLayout(ctx);
          return chrome;
        },
      },
      {
        copy: {
          title: 'Датировки',
          body: 'В этот же период расцветает Новгородская республика — особое государство на северо-западе Руси, управляемое народным собранием, вече.',
          placement: 'left',
        },
        layout: (ctx) => {
          const { layout } = buildDatesLayout(ctx);
          return layout;
        },
        chrome: (ctx) => {
          const { chrome } = buildDatesLayout(ctx, { events: true });
          return chrome;
        },
      },
    ],
  });

  /* ═══════════════════════ 12. FINALE ═══════════════════════ */
  scenes.push({
    id: 'finale',
    group: 'finale',
    groupLabel: 'Итоги',
    copy: {
      body: [
        'Новгородские грамоты — не просто источник, это удивительное окно в мир людей, живших за почти 10 веков до нас. Сквозь грамоты мы видим, как эти люди жили, о чём думали, чем были заняты.',
        'Проект основан на данных, собранных проектом «Древнерусские берестяные грамоты», и благодарит его создателей за данные, которыми они поделились.',
      ],
      credit: 'gramoty.ru / Корпус берестяных грамот',
    },
    layout: () => ({}),
    enter: () => { hidePeopleCloud(); showFinaleImage(); },
    exit: () => { hideFinaleImage(); },
  });

  return scenes;
}

/* ── Go! ──────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', init);
