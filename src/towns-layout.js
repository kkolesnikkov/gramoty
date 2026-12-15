/**
 * TownsLayout — горизонтальные полосы из одинаковых квадратов-грамот.
 * Один квадрат = одна грамота. Цвета — по городам/раскопам.
 *
 * Подписи полос рисуются НАД полосами, поэтому координаты квадратов
 * идентичны на слайдах с подписями и без них (ничего не «прыгает»),
 * а график начинается сразу за аннотацией и использует всю ширину.
 */

import { createSvgElement, townColor, formatNumberRu } from './utils.js';

export function buildTownsLayout(ctx, opts = {}) {
  const { width, height } = ctx;
  const towns = ctx.data.towns;
  if (!towns?.length) return { layout: {}, chrome: null };

  const showLabels = opts.showLabels || false;
  const mobile = width < 900;
  const visualLeft = mobile ? 0 : 500;
  const barsX = visualLeft + 28;
  const rightMargin = mobile ? 22 : 34;
  const top = mobile ? 112 : 70;
  const bottom = mobile ? 262 : 64;
  // Row gap doubles as the label strip above each bar.
  const rowGap = mobile ? 22 : 26;

  const layout = {};
  const chrome = [];

  const rows = towns.filter((row) => row.count > 0);
  if (!rows.length) return { layout: {}, chrome };

  const maxCount = Math.max(...rows.map((row) => row.count));
  const gridRows = 7;
  const maxCols = Math.ceil(maxCount / gridRows);

  const availableRowHeight = (height - top - bottom - rowGap * (rows.length - 1)) / rows.length;
  const barHeight = Math.max(28, Math.min(availableRowHeight * (mobile ? 0.82 : 0.9), 100));
  const pitchY = barHeight / gridRows;
  const maxBarWidth = width - barsX - rightMargin;
  const pitchX = Math.min(pitchY, maxBarWidth / Math.max(1, maxCols));
  const gap = Math.min(1.5, pitchX * 0.2);
  const dotSize = Math.max(2.2, Math.min(pitchX, pitchY) - gap);

  // Group docs by bucket, preserving the CSV's bucket order logically.
  const docsByBucket = new Map();
  for (const doc of ctx.documents) {
    if (!docsByBucket.has(doc.townBucket)) docsByBucket.set(doc.townBucket, []);
    docsByBucket.get(doc.townBucket).push(doc.id);
  }

  rows.forEach((row, rowIndex) => {
    const docs = docsByBucket.get(row.bucket) || [];
    const count = row.count;
    const cols = Math.max(1, Math.ceil(count / gridRows));
    const barWidth = cols * pitchX - gap;
    const barX = barsX;
    const barY = top + rowIndex * (barHeight + rowGap);
    const color = townColor(row.bucket);

    docs.slice(0, count).forEach((docId, index) => {
      const col = index % cols;
      const gridRow = Math.floor(index / cols);
      layout[docId] = {
        x: barX + col * pitchX + dotSize / 2,
        y: barY + gridRow * pitchY + dotSize / 2,
        w: dotSize,
        h: dotSize,
        rx: Math.min(dotSize * 0.28, 2.5),
        fill: color,
        opacity: 0.92,
        z: 0,
      };
    });

    if (showLabels) {
      const labelText = row.excavation ? `${row.town} · ${row.excavation}` : row.town;
      const label = createSvgElement('text', {
        x: barX,
        y: barY - 6,
        'font-size': mobile ? 10.5 : 12,
        fill: 'var(--text-secondary)',
        'font-family': 'var(--font-body)',
      });
      label.textContent = labelText;
      chrome.push(label);

      const countLabel = createSvgElement('text', {
        x: barX + barWidth + 8,
        y: barY + barHeight / 2,
        'dominant-baseline': 'middle',
        'font-size': 11,
        fill: 'var(--text-muted)',
        'font-family': 'var(--font-body)',
      });
      countLabel.textContent = formatNumberRu(count);
      chrome.push(countLabel);
    }
  });

  return { layout, chrome };
}
