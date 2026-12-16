/**
 * PeopleCanvas — рисует и анимирует иконки-людей через Canvas.
 * Зум — плавная интерполяция трансформа; смена режима подсветки —
 * мгновенная смена цвета точек (без кроссфейда, выделение не «пропадает»).
 *
 * Производительность: кадровый цикл работает только пока что-то реально
 * анимируется (появление, зум, перетекание цветов). На статичном облаке
 * цикл останавливается и не съедает CPU; любая новая команда будит его
 * через _wake().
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
    this._dirty = false;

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
    this._bindDprChange();
    // Кадровый цикл запускается по требованию (_wake), а не крутится вечно.
  }

  _resize() {
    // Кап 1..2: буфер больше 2× физического размера даёт нагрузку без выгоды.
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const rect = this.canvas.parentElement?.getBoundingClientRect() || { width: 1600, height: 900 };
    this.width = rect.width;
    this.height = rect.height;
    this._dpr = dpr;
    this.canvas.width = this.width * dpr;
    this.canvas.height = this.height * dpr;
    this.canvas.style.width = this.width + 'px';
    this.canvas.style.height = this.height + 'px';
    // Буфер пересоздан и очищен браузером: следующая отрисовка перерисует всё.
    this._dirty = true;
    this._wake();
  }

  _bindResize() {
    let timer;
    window.addEventListener('resize', () => {
      clearTimeout(timer);
      timer = setTimeout(() => { this._resize(); }, 200);
    });
  }

  /** Смена масштаба экрана (другой монитор, Ctrl+колесо) — пересобрать буфер. */
  _bindDprChange() {
    try {
      const mql = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      const onChange = () => {
        mql.removeEventListener?.('change', onChange);
        this._resize();
        this._bindDprChange();
      };
      mql.addEventListener?.('change', onChange);
    } catch {
      // Старые браузеры без matchMedia-листенеров: пропускаем.
    }
  }

  generateOnce(count = 3000, seed = 20241215) {
    if (this._generated) return;
    this._generated = true;
    this.people = [];
    this._dotStyles = new Array(count).fill(null);
    this._dirty = true;
    this._wake();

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
    this._dirty = true;
    this._wake();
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
    this._dirty = true;
    this._wake();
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
    this._dirty = true;
    this._wake();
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
    this._dirty = true;
    this._wake();
  }

  setActive(active) {
    const next = Boolean(active);
    if (next === this._active) return;
    this._active = next;
    if (next) {
      // Облако показано после простоя — перерисовать актуальным режимом.
      this._dirty = true;
      this._wake();
    } else if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  /** Будит кадровый цикл, если он остановлен и облако сейчас активно. */
  _wake() {
    if (this._active && this._rafId === null) {
      this._rafId = requestAnimationFrame(() => this._tick());
    }
  }

  /** Плавное появление всех точек с нуля. */
  revealAll(duration = 1000) {
    this._reveal = 0;
    this._revealStart = 0;
    this._revealDuration = Math.max(1, duration);
    this._mode = 'neutral';
    this.highlighted = new Set();
    this._goldSet = null;
    this._maleSet = null;
    this._femaleSet = null;
    this._chosenSet = null;
    this._graySet = null;
    this._target = { scale: 1, ox: 0, oy: 0 };
    this._dirty = true;
    this._wake();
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
    this._rafId = null;
    if (!this._active) return;

    let moving = false;

    if (this._reveal < 1 && this._revealStart) {
      const progress = Math.min(
        1,
        (performance.now() - this._revealStart) / this._revealDuration,
      );
      this._reveal = progress;
      if (progress >= 1) this._revealStart = 0;
      else moving = true;
    }

    if (this._reduced) {
      // No gliding zoom: jump straight to the target state.
      this._anim = { ...this._target };
    } else {
      const sc = this._anim;
      const tg = this._target;
      if (
        Math.abs(tg.scale - sc.scale) > 0.001 ||
        Math.abs(tg.ox - sc.ox) > 0.5 ||
        Math.abs(tg.oy - sc.oy) > 0.5
      ) {
        const speed = 0.08;
        sc.scale += (tg.scale - sc.scale) * speed;
        sc.ox += (tg.ox - sc.ox) * speed;
        sc.oy += (tg.oy - sc.oy) * speed;
        moving = true;
      } else {
        // Зум «доехал» — фиксируем точные значения, кадр больше не меняется.
        sc.scale = tg.scale;
        sc.ox = tg.ox;
        sc.oy = tg.oy;
      }
    }

    if (this._dirty || moving) {
      // Рисуем только пока что-то реально анимируется: появление, зум,
      // перетекание цветов. На статичном облаке цикл останавливается.
      const settled = this._draw();
      this._dirty = !settled;
      moving = moving || !settled;
    }

    if (this._dirty || moving) {
      this._rafId = requestAnimationFrame(() => this._tick());
    }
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

  /** Рисует кадр. Возвращает true, когда стили всех точек сошлись к цели. */
  _draw() {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const dpr = this._dpr || 1;
    ctx.save();
    // Полная очистка буфера в device-пикселях — иначе при dpr>1 за пределами
    // CSS-области остаются застывшие точки («следы кругов»).
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    const { scale, ox, oy } = this._anim;
    // Точки заданы в CSS-пикселях: умножаем трансформ на dpr, чтобы позиции
    // и радиусы на экране совпадали с математикой карточек при любом масштабе.
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);

    const visibleCount = Math.max(0, Math.ceil(this.people.length * this._reveal));

    // Плавное перетекание цвета/размера/прозрачности: каждая точка лерпится
    // к целевому стилю, никогда не исчезая и не мигая.
    const lerpSpeed = this._reduced ? 1 : 0.09;
    const styles = this._dotStyles || (this._dotStyles = this.people.map(() => null));
    let allSettled = true;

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
        // Точка доехала до целевого стиля — фиксируем точные значения, чтобы
        // кадры перестали отличаться и цикл мог остановиться.
        if (
          Math.abs(target.color[0] - cur.color[0]) <= 0.5 &&
          Math.abs(target.color[1] - cur.color[1]) <= 0.5 &&
          Math.abs(target.color[2] - cur.color[2]) <= 0.5 &&
          Math.abs(target.alpha - cur.alpha) <= 0.004 &&
          Math.abs(target.radius - cur.radius) <= 0.02
        ) {
          cur.color[0] = target.color[0];
          cur.color[1] = target.color[1];
          cur.color[2] = target.color[2];
          cur.alpha = target.alpha;
          cur.radius = target.radius;
        } else {
          allSettled = false;
        }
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
    return allSettled;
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
    // Следующий показ должен перерисоваться нейтральным режимом.
    this._dirty = true;
    this._wake();
  }

  clear() {
    this.people = [];
    this._generated = false;
    this.highlighted = new Set();
    this._goldSet = null;
    this._maleSet = null;
    this._femaleSet = null;
    this._chosenSet = null;
    this._graySet = null;
    this._target = { scale: 1, ox: 0, oy: 0 };
    this._anim = { scale: 1, ox: 0, oy: 0 };
    this._dotStyles = null;
    this._reveal = 1;
    this._revealStart = 0;
    this._dirty = true;
    this._wake();
  }
}
