export const SVG_NS = 'http://www.w3.org/2000/svg';

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function createSvgElement(tag, attrs = {}) {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value !== undefined && value !== null) {
      element.setAttribute(name, String(value));
    }
  }
  return element;
}

export function isEditableTarget(target) {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"]',
    ),
  );
}

export function isInteractiveTarget(target) {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'a, button, input, textarea, select, summary, [contenteditable=""], [contenteditable="true"], [data-no-swipe], [role="dialog"]',
    ),
  );
}

export function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function debounce(fn, wait = 120) {
  let timer = null;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), wait);
  };
}

/**
 * A deterministic pseudo-random function. Useful for fixed-seed selections
 * (the 177 highlighted people) that must be stable across reloads.
 */
export function seededRandom(seed = 20241215) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function formatNumberRu(value) {
  return new Intl.NumberFormat('ru-RU').format(value);
}

export function formatDecimalRu(value, digits = 1) {
  return new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

export function stripTags(text) {
  return text.replace(/<[^>]*>/g, '');
}

export function plainTextOrPlaceholder(text, fallback) {
  const cleaned = stripTags(text).trim();
  return cleaned.length > 2 ? cleaned : fallback;
}

export function resolveImageUrl(doc) {
  if (doc.imageOverride) return doc.imageOverride;
  if (doc.imageBase) {
    return doc.imageBase + '.gif';
  }
  return null;
}

export function resolveImageUrls(doc) {
  if (doc.imageOverride) return [doc.imageOverride];
  if (doc.imageBase) return [`${doc.imageBase}.gif`, `${doc.imageBase}.png`];
  return [];
}

export function townColor(bucket) {
  const map = {
    'nov-troitsky': 'var(--nov-troitsky)',
    'nov-nerevsky': 'var(--nov-nerevsky)',
    'nov-other': 'var(--nov-other)',
    'other-cities': 'var(--other-cities)',
    'staraya-russa': 'var(--other-town)',
    'torzhok': 'var(--other-town)',
    'smolensk': 'var(--other-town)',
  };
  return map[bucket] || 'var(--other-cities)';
}

export function genreColor(genre) {
  const G1 = new Set(['судебная запись', 'судебный протокол', 'завещание', 'челобитная']);
  const G2 = new Set(['иконопись', 'литургический текст', 'фрагмент церковного содержания', 'поминание']);
  const G3 = new Set(['хозяйственная запись', 'владельческая надпись на предмете']);
  if (G2.has(genre)) return 'var(--yellow)';
  if (G3.has(genre)) return 'var(--green)';
  if (G1.has(genre)) return 'var(--blue)';
  return 'var(--gray)';
}
