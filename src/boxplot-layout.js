/**
 * BoxplotLayout — горизонтальный boxplot жанров.
 * Без точек-грамот, компактнее.
 */

import { genreColor } from './utils.js';
import { scaleLinear } from 'd3';

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function quantile(sorted, q) {
  const n = sorted.length;
  if (!n) return 0;
  const pos = (n - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] * (hi - pos) + sorted[hi] * (pos - lo);
}

/**
 * Shared margins for the boxplot and the 1300-year line so both stay
 * aligned; on narrow screens the annotation becomes a bottom sheet, so the
 * chart gets small side margins and a reserved strip below.
 */
function boxplotMargins(width) {
  return width < 900
    ? { top: 104, right: 132, bottom: 262, left: 18 }
    : { top: 20, right: 220, bottom: 35, left: 520 };
}

export function buildBoxplotLayout(ctx, opts = {}) {
  const { width, height } = ctx;
  const dimUngrouped = opts.dimUngrouped === true;
  const boxplot = ctx.data.boxplot;
  if (!boxplot?.points?.length) return { layout: {}, chrome: null };

  const margin = boxplotMargins(width);
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const byGenre = {};
  for (const [path, genre, date] of boxplot.points) {
    if (!byGenre[genre]) byGenre[genre] = [];
    byGenre[genre].push({ path, date });
  }

  const genreGroups = ctx.meta?.genreGroups || {};
  const groupMap = {};
  for (const [g, members] of Object.entries(genreGroups)) {
    for (const m of members) groupMap[m] = g;
  }
  const groupOrder = ['yellow', 'green', 'gray', 'blue'];
  const grpIdx = (g) => { const gi = groupOrder.indexOf(groupMap[g] || 'gray'); return gi < 0 ? 2 : gi; };

  const sortedGenres = Object.keys(byGenre)
    .filter(g => (byGenre[g]?.length || 0) >= 6)
    .sort((a, b) => {
      const ga = grpIdx(a), gb = grpIdx(b);
      if (ga !== gb) return ga - gb;
      return median(byGenre[a].map(p => p.date)) - median(byGenre[b].map(p => p.date));
    });

  if (!sortedGenres.length) return { layout: {}, chrome: null };

  const allDates = boxplot.points.map(p => p[2]);
  const dateMin = Math.min(...allDates);
  const dateMax = Math.max(...allDates);
  const dateRange = dateMax - dateMin || 100;

  const genreCount = sortedGenres.length;
  const bandH = Math.min(plotH / genreCount, 36);
  const bandPad = bandH * 0.4;
  // Негрупповые жанры — тёмно-коричневые, заметно ярче фона.
  const bgDark = '#5a4833';

  const dateToX = scaleLinear()
    .domain([dateMin, dateRange ? dateMax : dateMax + 1])
    .range([margin.left, margin.left + plotW]);

  const layout = {};
  const chromeElements = [];
  const groupDividers = new Set();

  for (let gi = 0; gi < sortedGenres.length; gi++) {
    const genre = sortedGenres[gi];
    const cy = margin.top + (gi + 0.5) * bandH;
    const data = byGenre[genre];
    const dates = data.map(p => p.date).sort((a, b) => a - b);
    const n = data.length;
    const q1 = quantile(dates, 0.25);
    const q3 = quantile(dates, 0.75);
    const iqr = q3 - q1;
    const whiskerLow = Math.max(dates[0], q1 - 1.5 * iqr);
    const whiskerHigh = Math.min(dates[n - 1], q3 + 1.5 * iqr);
    const med = median(dates);
    const color = genreColor(genre);
    const isGrouped = groupMap[genre];
    const rectColor = isGrouped ? color : bgDark;
    const dimFactor = !isGrouped && dimUngrouped ? 0.45 : 1;

    // Разделители групп
    const grp = grpIdx(genre);
    if (!groupDividers.has(grp) && gi > 0) {
      const prevGrp = grpIdx(sortedGenres[gi - 1]);
      if (grp !== prevGrp) {
        const div = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        const yDiv = margin.top + gi * bandH;
        div.setAttribute('x1', margin.left); div.setAttribute('y1', yDiv);
        div.setAttribute('x2', width - margin.right); div.setAttribute('y2', yDiv);
        div.setAttribute('stroke', 'var(--text-muted)'); div.setAttribute('stroke-width', '0.5');
        div.setAttribute('stroke-dasharray', '3,3');
        chromeElements.push(div);
        groupDividers.add(grp);
      }
    }

    // Прямоугольник от whiskerLow до whiskerHigh
    const box = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    box.setAttribute('x', dateToX(whiskerLow));
    box.setAttribute('y', cy - bandPad / 2);
    box.setAttribute('width', Math.max(2, dateToX(whiskerHigh) - dateToX(whiskerLow)));
    box.setAttribute('height', bandPad);
    box.setAttribute('fill', rectColor);
    box.setAttribute('opacity', String(0.3 * dimFactor));
    box.setAttribute('rx', '2');
    chromeElements.push(box);

    // IQR
    const iqrBox = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    iqrBox.setAttribute('x', dateToX(q1));
    iqrBox.setAttribute('y', cy - bandPad / 2);
    iqrBox.setAttribute('width', Math.max(2, dateToX(q3) - dateToX(q1)));
    iqrBox.setAttribute('height', bandPad);
    iqrBox.setAttribute('fill', rectColor);
    iqrBox.setAttribute('opacity', String(0.5 * dimFactor));
    iqrBox.setAttribute('rx', '2');
    chromeElements.push(iqrBox);

    // Медиана
    const medLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    medLine.setAttribute('x1', dateToX(med));
    medLine.setAttribute('y1', cy - bandPad / 2 - 2);
    medLine.setAttribute('x2', dateToX(med));
    medLine.setAttribute('y2', cy + bandPad / 2 + 2);
    medLine.setAttribute('stroke', rectColor);
    medLine.setAttribute('stroke-width', '2');
    medLine.setAttribute('opacity', String(dimFactor));
    chromeElements.push(medLine);

    // Название жанра справа — перенос не более чем на 2 строки
    const maxChars = 17;
    let lines;
    if (genre.length <= maxChars) {
      lines = [genre];
    } else {
      const mid = Math.floor(genre.length / 2);
      let split = mid;
      for (let i = mid; i < Math.min(genre.length, mid + 12); i++) {
        if (genre[i] === ' ') { split = i; break; }
      }
      if (split === mid) { split = Math.max(mid, 8); }
      lines = [genre.slice(0, split).trim(), genre.slice(split).trim()];
    }
    const lineH = 14;
    for (let li = 0; li < lines.length; li++) {
      const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      label.setAttribute('x', width - margin.right + 6);
      label.setAttribute('y', cy - (lines.length - 1) * lineH / 2 + li * lineH);
      label.setAttribute('dy', '0.35em');
      label.setAttribute('font-size', '12');
      label.setAttribute('fill', 'var(--text-secondary)');
      label.setAttribute('font-family', 'var(--font-body)');
      label.setAttribute('opacity', String(dimFactor));
      label.textContent = lines[li];
      chromeElements.push(label);
    }
  }

  // Ось времени (века) — подписи под графиком
  const centuries = [1000, 1050, 1100, 1150, 1200, 1250, 1300, 1350, 1400, 1450, 1500]
    .filter(y => y >= dateMin && y <= dateMax);
  for (const y of centuries) {
    const x = dateToX(y);
    const tick = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    tick.setAttribute('x1', x); tick.setAttribute('y1', margin.top);
    tick.setAttribute('x2', x); tick.setAttribute('y2', height - margin.bottom);
    tick.setAttribute('stroke', 'var(--text-muted)'); tick.setAttribute('stroke-width', '0.5');
    tick.setAttribute('opacity', '0.2');
    chromeElements.push(tick);

    const lbl = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    lbl.setAttribute('x', x); lbl.setAttribute('y', height - margin.bottom + 14);
    lbl.setAttribute('text-anchor', 'middle');
    lbl.setAttribute('font-size', '10');
    lbl.setAttribute('fill', 'var(--text-muted)');
    lbl.setAttribute('font-family', 'var(--font-body)');
    lbl.textContent = String(y);
    chromeElements.push(lbl);
  }

  return { layout, chrome: chromeElements };
}

/**
 * Линия 1300 года (непрерывная, без подписи)
 */
export function buildYearLine1300(ctx) {
  const { width, height } = ctx;
  const boxplot = ctx.data.boxplot;
  if (!boxplot?.points?.length) return null;

  const margin = boxplotMargins(width);
  const plotW = width - margin.left - margin.right;
  const allDates = boxplot.points.map(p => p[2]);
  const dateMin = Math.min(...allDates);
  const dateMax = Math.max(...allDates);
  const dateRange = dateMax - dateMin || 100;

  const x1300 = margin.left + ((1300 - dateMin) / dateRange) * plotW;

  const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  line.setAttribute('x1', x1300); line.setAttribute('y1', margin.top);
  line.setAttribute('x2', x1300); line.setAttribute('y2', height - margin.bottom);
  line.setAttribute('stroke', '#B85C5C');
  line.setAttribute('stroke-width', '1.5');
  return line;
}
