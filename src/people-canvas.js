/**
 * PeopleCanvas — рисует и анимирует иконки-людей через Canvas.
 * Зум — плавная интерполяция трансформа; смена режима подсветки —
 * мгновенная смена цвета точек (без кроссфейда, выделение не «пропадает»).
 */

export class PeopleCanvas {
  constructor({ canvas }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.people = [];
    this._generated = false;

    this.highlighted = new Set();
    this._maleSet = null;
    this._femaleSet = null;
    this._goldSet = null;
    this._chosenSet = null;
    this._graySet = null;

    this._anim = { scale: 1, ox: 0, oy: 0 };
    this._target = { scale: 1, ox: 0, oy: 0 };
    this._mode = 'neutral';
    this._dotStyles = null; // текущие (анимируемые) стили точек
    this._rafId = null;
    this._active = false;

    this._reveal = 1;
    this._revealStart = 0;
    this._revealDuration = 0;

    this._reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    try {
      const media = window.matchMedia('(prefers-reduced-motion: reduce)');
      media.addEventListener?.('change', (event) => {
        this._reduced = event.matches;
      });
    } catch {
      // Older browsers without matchMedia listeners: keep the default.
    }

    this._resize();
    this._bindResize();
    this._tick();
  }

  _resize() {
    const dpr = window.devicePixelRatio || 1;
    const rect = this.canvas.parentElement?.getBoundingClientRect() || { width: 1600, height: 900 };
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = this.width * dpr;
    this.canvas.height = this.height * dpr;
    this.canvas.style.width = this.width + 'px';
    this.canvas.style.height = this.height + 'px';
    this.ctx.scale(dpr, dpr);
  }

  _bindResize() {
    let timer;
    window.addEventListener('resize', () => {
      clearTimeout(timer);
      timer = setTimeout(() => { this._resize(); }, 200);
    });
  }

  generateOnce(count = 3000, seed = 20241215) {
    if (this._generated) return;
    this._generated = true;
    this.people = [];
    this._dotStyles = new Array(count).fill(null);

    let state = seed >>> 0;
    function rand() {
      state += 0x6d2b79f5;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    for (let i = 0; i < count; i++) {
      const u1 = rand() || 0.0001;
      const u2 = rand() || 0.0001;
      const radius = Math.sqrt(-2 * Math.log(u1)) * 0.18;
      const angle = 2 * Math.PI * u2;
      let x = 0.5 + Math.cos(angle) * radius;
      let y = 0.5 + Math.sin(angle) * radius * 0.85;
      if (rand() < 0.12) { x = rand(); y = rand(); }
      x = Math.max(0, Math.min(1, x));
      y = Math.max(0, Math.min(1, y));
      this.people.push({ x, y, i });
    }
  }

  // ===== РЕЖИМЫ =====
  // Смена режима меняет только цвет/размер точек — мгновенно, без фейда.

  highlightGold(indices) {
    this._reveal = 1;
    this._revealStart = 0;
    this._mode = 'gold';
    this.highlighted = new Set();
    this._goldSet = new Set(indices || []);
    this._maleSet = null;
    this._femaleSet = null;
    this._chosenSet = null;
    this._graySet = null;
    this._target = { scale: 1, ox: 0, oy: 0 };
  }

  setGenderColors(maleIds, femaleIds, chosenIds, grayIds) {
    this._reveal = 1;
    this._revealStart = 0;
    this._mode = 'gender';
    this._maleSet = new Set(maleIds || []);
    this._femaleSet = new Set(femaleIds || []);
    this._chosenSet = new Set(chosenIds || maleIds || []);
    this._graySet = grayIds ? new Set(grayIds) : null;
    this._goldSet = null;
    this.highlighted = new Set();
    this._target = { scale: 1, ox: 0, oy: 0 };
  }

  /**
   * Режим историй: только главные точки (одна/две) — оранжевые и крупные,
   * остальные точки остаются нейтральными, без какой-либо подсветки.
   */
  highlightOrange(indices, doZoom = true) {
    this._reveal = 1;
    this._revealStart = 0;
    this._mode = 'story';
    this.highlighted = new Set(indices || []);
    this._goldSet = null;
    this._maleSet = null;
    this._femaleSet = null;
    this._chosenSet = null;
    this._graySet = null;

    if (doZoom && indices && indices.size > 0) {
      let avgX = 0;
      let avgY = 0;
      for (const idx of indices) {
        const p = this.people[idx];
        if (p) { avgX += p.x; avgY += p.y; }
      }
      avgX /= indices.size;
      avgY /= indices.size;
      const scale = 2.8;
      this._target = {
        scale,
        ox: this.width * 0.5 - avgX * this.width * scale,
        oy: this.height * 0.5 - avgY * this.height * scale,
      };
    } else {
      this._target = { scale: 1, ox: 0, oy: 0 };
    }
  }

  resetMode() {
    this._reveal = 1;
    this._revealStart = 0;
    this._mode = 'neutral';
    this.highlighted = new Set();
    this._goldSet = null;
    this._maleSet = null;
    this._femaleSet = null;
    this._chosenSet = null;
    this._graySet = null;
    this._target = { scale: 1, ox: 0, oy: 0 };
  }

  setActive(active) {
    this._active = Boolean(active);
  }

  /** Плавное появление всех точек с нуля. */
  revealAll(duration = 1000) {
    this._reveal = 0;
    this._revealStart = performance.now();
    this._revealDuration = Math.max(1, duration);
    this._mode = 'neutral';
    this.highlighted = new Set();
    this._goldSet = null;
    this._maleSet = null;
    this._femaleSet = null;
    this._chosenSet = null;
    this._graySet = null;
    this._target = { scale: 1, ox: 0, oy: 0 };
    // With reduced motion the cloud must appear at once, no gradual reveal.
    if (this._reduced) {
      this._reveal = 1;
      this._revealStart = 0;
    }
  }

  /** Экранные координаты (CSS px) подсвеченных точек — для карточек. */
  getHighlightScreenPositions() {
    // Final zoom target (the glide animation converges to it), so cards sit
    // next to where the dots WILL be, not where they were before the zoom.
    const { scale, ox, oy } = this._target;
    const positions = [];
    for (const idx of this.highlighted) {
      const p = this.people[idx];
      if (p) {
        positions.push({
          x: ox + p.x * this.width * scale,
          y: oy + p.y * this.height * scale,
        });
      }
    }
    return positions;
  }

  // ===== АНИМАЦИОННЫЙ ЦИКЛ =====

  _tick() {
    this._rafId = requestAnimationFrame(() => this._tick());
    if (!this._active) return;

    if (this._reveal < 1 && this._revealStart) {
      const progress = Math.min(
        1,
        (performance.now() - this._revealStart) / this._revealDuration,
      );
      this._reveal = progress;
      if (progress >= 1) this._revealStart = 0;
    }

    if (this._reduced) {
      // No gliding zoom: jump straight to the target state.
      this._anim = { ...this._target };
    } else {
      const sc = this._anim;
      const tg = this._target;
      const speed = 0.08;
      sc.scale += (tg.scale - sc.scale) * speed;
      sc.ox += (tg.ox - sc.ox) * speed;
      sc.oy += (tg.oy - sc.oy) * speed;
    }

    this._draw();
  }

  /** Целевой стиль точки в текущем режиме (RGB-числа для интерполяции). */
  _targetStyle(p) {
    const NEUTRAL = [122, 92, 58]; // #7A5C3A
    const MALE = [76, 120, 168]; // #4C78A8
    const FEMALE = [201, 74, 74]; // #C94A4A
    const GOLD = [230, 180, 0]; // #E6B400
    const ORANGE = [228, 114, 0]; // #E47200
    const GRAY = [128, 128, 128]; // #808080 — пол не указан
    const NORMAL_R = 3;
    const BIG_R = 6;
    const GOLD_R = 4.6;

    const isOrange = this.highlighted.has(p.i);
    const isGold = this._goldSet?.has(p.i);
    const isMale = this._maleSet?.has(p.i);
    const isFemale = this._femaleSet?.has(p.i);
    const isChosen = this._chosenSet?.has(p.i);

    switch (this._mode) {
      case 'story':
        // Только главные точки подсвечены.
        if (isOrange) return { color: ORANGE, alpha: 1, radius: BIG_R };
        return { color: NEUTRAL, alpha: 0.6, radius: NORMAL_R };
      case 'gold':
        if (isGold) return { color: GOLD, alpha: 0.9, radius: GOLD_R };
        return { color: NEUTRAL, alpha: 0.6, radius: NORMAL_R };
      case 'gender':
        // Ровно 480 мужчин, 42 женщины; остальные упомянутые — серые.
        if (isChosen) {
          const isGray = this._graySet?.has(p.i);
          return {
            color: isMale ? MALE : isFemale ? FEMALE : isGray ? GRAY : NEUTRAL,
            alpha: 0.9,
            radius: BIG_R,
          };
        }
        return { color: NEUTRAL, alpha: 0.6, radius: NORMAL_R };
      default:
        return { color: NEUTRAL, alpha: 0.13, radius: NORMAL_R };
    }
  }

  _draw() {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const { scale, ox, oy } = this._anim;
    ctx.setTransform(scale, 0, 0, scale, ox, oy);

    const visibleCount = Math.max(0, Math.ceil(this.people.length * this._reveal));

    // Плавное перетекание цвета/размера/прозрачности: каждая точка лерпится
    // к целевому стилю, никогда не исчезая и не мигая.
    const lerpSpeed = this._reduced ? 1 : 0.09;
    const styles = this._dotStyles || (this._dotStyles = this.people.map(() => null));

    for (let index = 0; index < visibleCount; index += 1) {
      const p = this.people[index];
      const target = this._targetStyle(p);
      let cur = styles[p.i];
      if (!cur) {
        cur = {
          color: target.color.slice(),
          alpha: target.alpha,
          radius: target.radius,
          css: undefined,
          r: -1, g: -1, b: -1,
        };
        styles[p.i] = cur;
      } else {
        const k = lerpSpeed;
        cur.color[0] += (target.color[0] - cur.color[0]) * k;
        cur.color[1] += (target.color[1] - cur.color[1]) * k;
        cur.color[2] += (target.color[2] - cur.color[2]) * k;
        cur.alpha += (target.alpha - cur.alpha) * k;
        cur.radius += (target.radius - cur.radius) * k;
      }

      const r = Math.round(cur.color[0]);
      const g = Math.round(cur.color[1]);
      const b = Math.round(cur.color[2]);
      if (cur.r !== r || cur.g !== g || cur.b !== b || cur.css === undefined) {
        cur.css = `rgb(${r},${g},${b})`;
        cur.r = r;
        cur.g = g;
        cur.b = b;
      }

      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, cur.radius, 0, Math.PI * 2);
      ctx.fillStyle = cur.css;
      ctx.globalAlpha = cur.alpha;
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // ===== ВСПОМОГАТЕЛЬНЫЕ =====

  destroy() {
    // Сбрасываем цвета, но не сбрасываем _generated — точки остаются.
    this._mode = 'neutral';
    this.highlighted = new Set();
    this._goldSet = null;
    this._maleSet = null;
    this._femaleSet = null;
    this._chosenSet = null;
    this._graySet = null;
    this._target = { scale: 1, ox: 0, oy: 0 };
  }

  clear() {
    this.people = [];
    this._generated = false;
    this.highlighted = new Set();
    this._goldSet = null;
    this._maleSet = null;
    this._femaleSet = null;
    this._chosenSet = null;
    this._target = { scale: 1, ox: 0, oy: 0 };
    this._anim = { scale: 1, ox: 0, oy: 0 };
    this._dotStyles = null;
    this._reveal = 1;
    this._revealStart = 0;
  }
}
