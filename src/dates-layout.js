/**
 * DatesLayout — гистограмма по 25-летним интервалам.
 *
 * Столбцы собираются из точек-грамот: у всех точек одинаковый размер,
 * в столбце ровно столько точек, сколько грамот попадает в интервал,
 * все столбцы выровнены по нижней линии графика.
 * Полупрозрачная подложка столбца обрамляет колонку точек точно по её размеру.
 */

import { createSvgElement, formatNumberRu } from './utils.js';
import { scaleLinear } from 'd3';

const DOT_COLS = 4;
const DOT_GAP = 1.0;

const EVENTS = [
  {
    year: 1015,
    label: 'Первое упоминание',
    label2: 'новгородского вече',
    labelRow: 4,
  },
  { year: 1136, label: 'Возникновение Новгородской республики', labelRow: 2 },
  { year: 1147, label: 'Первое упоминание Москвы в летописи', labelRow: 3 },
  { year: 1242, label: 'Ледовое побоище', labelRow: 4 },
  {
    year: 1478,
    label: 'Новгородская республика',
    label2: 'прекращает существование',
  },
];

export function buildDatesLayout(ctx, opts = {}) {
  const { width, height } = ctx;
  const dates = ctx.data.dates;
  if (!dates?.length) return { layout: {}, chrome: null };

  const mobile = width < 900;
  const visualLeft = mobile ? 0 : 500;
  const showEvents = opts.events === true;
  const left = visualLeft + (mobile ? 34 : 68);
  const right = mobile ? 16 : 30;
  // Keep the plot area identical on both steps (events are added later).
  const top = mobile ? 116 : 120;
  const bottom = mobile ? 262 : 64;
  const plotW = width - left - right;
  const plotH = height - top - bottom;
  const baseline = top + plotH;
  const domainStart = 1000;
  const domainEnd = 1500;

  const xScale = scaleLinear()
    .domain([domainStart, domainEnd])
    .range([left, left + plotW]);

  const layout = {};
  const chrome = [];

  // Документы сортируются по дате и распределяются по накопленному
  // ожидаемому количеству из date_distribution.csv — в каждом столбце
  // оказывается ровно ожидаемое число точек.
  const sortedDocs = [...ctx.documents].sort(
    (a, b) => (a.dateValue || 0) - (b.dateValue || 0),
  );
  const docsByBin = dates.map(() => []);
  let acc = 0;
  let docIndex = 0;
  dates.forEach((bin, i) => {
    acc += bin.expected;
    const target = Math.round(acc);
    while (docIndex < target && docIndex < sortedDocs.length) {
      docsByBin[i].push(sortedDocs[docIndex]);
      docIndex += 1;
    }
  });
  while (docIndex < sortedDocs.length) {
    docsByBin[docsByBin.length - 1].push(sortedDocs[docIndex]);
    docIndex += 1;
  }

  // Единый размер точек: самый высокий столбец заполняет высоту графика.
  const slotGap = 4;
  const slotW = Math.max(4, plotW / dates.length - slotGap);
  const maxCount = Math.max(1, ...docsByBin.map((d) => d.length));
  const rowsMax = Math.ceil(maxCount / DOT_COLS);
  const dotSize = Math.max(
    0.5,
    Math.min(
      (slotW - (DOT_COLS - 1) * DOT_GAP) / DOT_COLS,
      (plotH - (rowsMax - 1) * DOT_GAP) / rowsMax,
    ),
  );

  // x labels every 100 years
  for (let year = 1100; year <= 1500; year += 100) {
    const x = xScale(year);
    const label = createSvgElement('text', {
      x,
      y: baseline + 22,
      'text-anchor': 'middle',
      'font-size': 11,
      fill: 'var(--text-muted)',
      'font-family': 'var(--font-body)',
    });
    label.textContent = String(year);
    chrome.push(label);
    chrome.push(
      createSvgElement('line', {
        x1: x,
        x2: x,
        y1: baseline,
        y2: baseline + 4,
        stroke: 'var(--text-muted)',
        'stroke-width': 0.8,
      }),
    );
  }

  const axisLabel = createSvgElement('text', {
    x: left + plotW / 2,
    y: mobile ? baseline + 42 : height - 16,
    'text-anchor': 'middle',
    'font-size': 11,
    fill: 'var(--text-muted)',
    'font-family': 'var(--font-body)',
  });
  axisLabel.textContent = 'Приблизительная дата';
  chrome.push(axisLabel);

  dates.forEach((bin, index) => {
    const docs = docsByBin[index] || [];
    const count = docs.length;
    if (!count) return;

    const rows = Math.ceil(count / DOT_COLS);
    const usedW = DOT_COLS * dotSize + (DOT_COLS - 1) * DOT_GAP;
    const usedH = rows * dotSize + (rows - 1) * DOT_GAP;
    const slotX = xScale(bin.start) + slotGap / 2;
    const barX = slotX + (slotW - usedW) / 2;
    const barY = baseline - usedH;

    docs.forEach((doc, i) => {
      const col = i % DOT_COLS;
      // заполняем сетку снизу вверх: неполный ряд всегда оказывается сверху,
      // нижний край каждого столбца — полный ряд точек на базовой линии
      const row = rows - 1 - Math.floor(i / DOT_COLS);
      layout[doc.id] = {
        x: barX + col * (dotSize + DOT_GAP) + dotSize / 2,
        y: barY + row * (dotSize + DOT_GAP) + dotSize / 2,
        w: dotSize,
        h: dotSize,
        rx: Math.min(2, dotSize * 0.25),
        fill: 'var(--histogram)',
        opacity: 0.8,
        z: 0,
      };
    });

    const countLabel = createSvgElement('text', {
      x: barX + usedW / 2,
      y: barY - 6,
      'text-anchor': 'middle',
      'font-size': 9,
      fill: 'var(--text-muted)',
      'font-family': 'var(--font-body)',
    });
    countLabel.textContent = formatNumberRu(count);
    chrome.push(countLabel);
  });

  // event lines + labels
  if (showEvents) {
    EVENTS.forEach((event, index) => {
      const x = xScale(event.year);
      if (x < left || x > left + plotW) return;

      chrome.push(
        createSvgElement('line', {
          x1: x,
          x2: x,
          y1: top,
          y2: baseline,
          stroke: '#4a3520',
          'stroke-width': 1.1,
          opacity: 0.65,
        }),
      );

      // На мобильном подписи остаются в исходном стеке; на десктопе
      // отдельным событиям можно задать свой ряд (labelRow) и якорь.
      const row = mobile ? index : (event.labelRow ?? index);
      const anchor =
        event.anchorEnd || x > left + plotW * 0.75 ? 'end' : 'start';
      const labelX = anchor === 'end' ? x - 4 : x + 4;
      const label = createSvgElement('text', {
        x: labelX,
        y: mobile ? top + 12 + row * 16 : 12 + row * 19,
        'text-anchor': anchor,
        'font-size': 10,
        fill: '#4a3520',
        'font-family': 'var(--font-body)',
      });
      label.textContent = `${event.year} — ${event.label}`;
      chrome.push(label);

      if (event.label2 && !mobile) {
        const label2 = createSvgElement('text', {
          x: labelX,
          y: 12 + (row + 1) * 19,
          'text-anchor': anchor,
          'font-size': 10,
          fill: '#4a3520',
          'font-family': 'var(--font-body)',
        });
        label2.textContent = event.label2;
        chrome.push(label2);
      }
    });
  }

  return { layout, chrome };
}

// kept for compatibility with the older scene import
export function buildEventLines(ctx) {
  return buildDatesLayout(ctx, { events: true }).chrome;
}
