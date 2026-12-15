import { gsap } from 'gsap';
import { clamp, createSvgElement, prefersReducedMotion } from './utils.js';

const DEFAULT_STATE = {
  x: 0,
  y: 0,
  w: 12,
  h: 12,
  fill: '#4C78A8',
  opacity: 1,
  rx: 0.06,
  rotation: 0,
  z: 0,
};

const DEFAULT_TRANSITION = {
  duration: 1.15,
  ease: 'power2.inOut',
  exit: 'left',
  enter: 'right',
  stagger: 0.3,
  // 'fade' — старый chrome гаснет, новый вплывает; 'instant' — мгновенная
  // подмена без движения (для сменных состояний одного графика, например
  // приглушение на боксплоте), применяется только если флаг у ОБЕИХ сцен.
  chrome: 'fade',
};

function numeric(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function normalizeState(raw = {}) {
  return {
    ...DEFAULT_STATE,
    ...raw,
    x: numeric(raw.x, DEFAULT_STATE.x),
    y: numeric(raw.y, DEFAULT_STATE.y),
    w: Math.max(0.1, numeric(raw.w, DEFAULT_STATE.w)),
    h: Math.max(0.1, numeric(raw.h, DEFAULT_STATE.h)),
    fill: raw.fill || DEFAULT_STATE.fill,
    opacity: clamp(numeric(raw.opacity, DEFAULT_STATE.opacity), 0, 1),
    rx: numeric(raw.rx, DEFAULT_STATE.rx),
    rotation: numeric(raw.rotation, DEFAULT_STATE.rotation),
    z: numeric(raw.z, DEFAULT_STATE.z),
  };
}

function normalizeLayout(raw) {
  if (!raw) return {};
  const objects = raw.objects && typeof raw.objects === 'object' ? raw.objects : raw;
  const result = {};
  for (const [id, state] of Object.entries(objects)) {
    if (!state) continue;
    result[id] = normalizeState(state);
  }
  return result;
}

function statesEqual(a, b) {
  return (
    Math.abs(a.x - b.x) < 0.001 &&
    Math.abs(a.y - b.y) < 0.001 &&
    Math.abs(a.w - b.w) < 0.001 &&
    Math.abs(a.h - b.h) < 0.001 &&
    Math.abs(a.opacity - b.opacity) < 0.001 &&
    Math.abs(a.rotation - b.rotation) < 0.001 &&
    a.fill === b.fill
  );
}

export class StoryEngine {
  constructor({
    scenes,
    data,
    svg,
    objectsLayer,
    chromeLayer,
    copyPanel,
    onChange,
  }) {
    this.scenes = scenes;
    this.data = data;
    this.svg = svg;
    this.objectsLayer = objectsLayer;
    this.chromeLayer = chromeLayer;
    this.copyPanel = copyPanel;
    this.onChange = onChange || (() => {});

    this.states = [];
    this.groups = [];
    this.sceneStepCounts = [];
    this.sceneOffsets = [];
    this._buildStates();

    this.nodes = new Map();
    this.currentIndex = -1;
    this.initialized = false;
    this.currentLayout = null;
    this.currentChrome = null;
    this.chromeOldRoot = null;
    this.chromeTweens = [];
    this.transition = null;
    this.transitioning = false;

    this.reducedMotion = prefersReducedMotion();
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    media.addEventListener?.('change', (event) => {
      this.reducedMotion = event.matches;
    });
  }

  _buildStates() {
    this.scenes.forEach((scene, sceneIndex) => {
      const steps =
        Array.isArray(scene.steps) && scene.steps.length ? scene.steps : [{}];
      this.sceneStepCounts[sceneIndex] = steps.length;
      this.sceneOffsets[sceneIndex] = this.states.length;

      steps.forEach((step, stepIndex) => {
        const group = step.group || scene.group || 'intro';
        const state = {
          index: this.states.length,
          scene,
          step,
          sceneIndex,
          stepIndex,
          group,
          groupLabel: step.groupLabel || scene.groupLabel || group,
        };
        this.states.push(state);
        if (!this.groups.some((entry) => entry.id === group)) {
          this.groups.push({
            id: group,
            label: state.groupLabel,
            firstIndex: state.index,
          });
        }
      });
    });
  }

  getState(index = this.currentIndex) {
    return this.states[index] || null;
  }

  getStateCount() {
    return this.states.length;
  }

  getGroupStarts() {
    return this.groups;
  }

  getHash(index = this.currentIndex) {
    const state = this.getState(index);
    if (!state) return '#/s/0/0';
    return `#/s/${state.sceneIndex}/${state.stepIndex}`;
  }

  routeToIndex(sceneIndex, stepIndex = 0) {
    if (!this.states.length) return 0;
    const safeScene = clamp(
      Number.isFinite(Number(sceneIndex)) ? Number(sceneIndex) : 0,
      0,
      this.scenes.length - 1,
    );
    const maxStep = Math.max(0, this.sceneStepCounts[safeScene] - 1);
    const safeStep = clamp(
      Number.isFinite(Number(stepIndex)) ? Number(stepIndex) : 0,
      0,
      maxStep,
    );
    return this.sceneOffsets[safeScene] + safeStep;
  }

  contextFor(state) {
    return {
      scene: state.scene,
      step: state.step,
      sceneIndex: state.sceneIndex,
      stepIndex: state.stepIndex,
      stateIndex: state.index,
      mode: this.mode,
      width: this.width,
      height: this.height,
      data: this.data,
      meta: this.data.meta,
      docs: this.data.documentsById,
      documents: this.data.documents,
      reducedMotion: this.reducedMotion,
    };
  }

  setViewport({ mode, width, height }) {
    this.finishTransition();
    this.mode = mode;
    this.width = width;
    this.height = height;
    this.svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

    if (this.initialized) {
      this.refreshInstant();
    }
  }

  start(index = 0) {
    const safeIndex = clamp(index, 0, this.states.length - 1);
    const state = this.states[safeIndex];
    if (!state) return;
    const ctx = this.contextFor(state);
    const layout = normalizeLayout((state.step.layout || state.scene.layout)?.(ctx));

    this.applyFinalLayout(layout);
    this.installChrome(this.buildChrome(state, ctx));
    this.copyPanel.set(this.resolveCopy(state, ctx), { animate: false });
    this.currentIndex = safeIndex;
    this.currentLayout = layout;
    this.initialized = true;
    this.callEnter(state);
    this.onChange(this.getStateInfo());
  }

  refreshInstant() {
    if (!this.initialized) return;
    const state = this.getState();
    if (!state) return;
    const ctx = this.contextFor(state);
    const layout = normalizeLayout((state.step.layout || state.scene.layout)?.(ctx));

    this.applyFinalLayout(layout);
    this.installChrome(this.buildChrome(state, ctx));
    this.copyPanel.set(this.resolveCopy(state, ctx), { animate: false });
    this.currentLayout = layout;
    this.onChange(this.getStateInfo());
  }

  getStateInfo() {
    const state = this.getState();
    return {
      index: this.currentIndex,
      state,
      targetIndex: this.currentIndex,
      transitioning: this.transitioning,
      count: this.states.length,
    };
  }

  goTo(index) {
    const safeIndex = clamp(index, 0, this.states.length - 1);
    if (!this.initialized) {
      this.start(safeIndex);
      return;
    }

    if (safeIndex === this.currentIndex) {
      if (this.transitioning) this.finishTransition();
      return;
    }

    if (this.transitioning) this.finishTransition();

    const fromState = this.getState();
    const toState = this.states[safeIndex];
    const fromCtx = this.contextFor(fromState);
    const toCtx = this.contextFor(toState);
    const fromLayout = this.currentLayout || {};
    const toLayout = normalizeLayout((toState.step.layout || toState.scene.layout)?.(toCtx));
    const copy = this.resolveCopy(toState, toCtx);
    const chrome = this.buildChrome(toState, toCtx);
    const targetCfg = this.getTransitionConfig(toState);
    const enterDelay = targetCfg.delay || 0;
    fromCtx.nextState = toState;

    this.currentIndex = safeIndex;
    this.transitioning = true;
    this.callExit(fromState, fromCtx);

    this.copyPanel.set(copy, { animate: true, delay: enterDelay });
    this.startChromeTransition(chrome, fromState, toState, toCtx, enterDelay);

    const transition = this.startObjectTransition({
      fromState,
      toState,
      fromLayout,
      toLayout,
      fromCtx,
      toCtx,
      enterDelay,
    });

    this.transition = {
      fromState,
      toState,
      fromLayout,
      toLayout,
      fromCtx,
      toCtx,
      chrome,
      ...transition,
    };

    this.onChange(this.getStateInfo());
    this.transition.timeline?.play(0);
  }

  finishTransition() {
    if (!this.transition) {
      this.transitioning = false;
      return;
    }
    const transition = this.transition;
    if (transition.timeline) {
      transition.timeline.kill();
      transition.timeline = null;
    }
    this.finalizeTransition(transition);
  }

  finalizeTransition(transition) {
    this.applyFinalLayout(transition.toLayout);
    this.finishChrome();
    this.copyPanel.finish();
    this.currentLayout = transition.toLayout;
    this.transitioning = false;
    this.transition = null;
    this.callEnter(transition.toState);
    this.onChange(this.getStateInfo());
  }

  completeTransition() {
    if (!this.transition) return;
    const transition = this.transition;
    transition.timeline = null;
    this.finalizeTransition(transition);
  }

  resolveCopy(state, ctx) {
    if (state.step.copy) {
      return typeof state.step.copy === 'function'
        ? state.step.copy(ctx)
        : state.step.copy;
    }
    if (state.scene.copy) {
      return typeof state.scene.copy === 'function'
        ? state.scene.copy(ctx)
        : state.scene.copy;
    }
    return null;
  }

  buildChrome(state, ctx) {
    const factory = state.step.chrome || state.scene.chrome;
    if (typeof factory !== 'function') return null;
    const result = factory(ctx);
    if (!result) return null;

    const root = createSvgElement('g', { class: 'chrome-state' });
    if (result instanceof SVGElement) {
      root.appendChild(result);
    } else if (typeof result[Symbol.iterator] === 'function') {
      for (const node of result) {
        if (node instanceof SVGElement) root.appendChild(node);
      }
    }
    if (!root.childElementCount) return null;

    this.chromeLayer.appendChild(root);
    return { root, state, ctx };
  }

  installChrome(chrome) {
    this.killChromeTweens();
    if (this.chromeOldRoot?.remove) this.chromeOldRoot.remove();
    this.chromeOldRoot = null;
    if (this.currentChrome?.root && this.currentChrome.root !== chrome?.root) {
      this.currentChrome.root.remove();
    }
    this.currentChrome = chrome || null;
    if (chrome?.root) {
      gsap.set(chrome.root, { opacity: 1, y: 0, display: '' });
    }
  }

  startChromeTransition(newChrome, fromState, toState, toCtx, delay = 0) {
    this.killChromeTweens();
    if (this.chromeOldRoot?.remove) this.chromeOldRoot.remove();
    this.chromeOldRoot = null;

    // Мгновенная подмена chrome: график не «дёргается» и не мигает.
    const oldChrome = this.currentChrome;
    const targetCfg = this.getTransitionConfig(toState);
    const sourceCfg = this.getTransitionConfig(fromState);
    if (
      targetCfg.chrome === 'instant' &&
      sourceCfg.chrome === 'instant' &&
      oldChrome?.root
    ) {
      oldChrome.root.remove();
      this.currentChrome = newChrome || null;
      if (newChrome?.root) {
        gsap.set(newChrome.root, { opacity: 1, y: 0, pointerEvents: 'none', display: '' });
      }
      return;
    }

    this.currentChrome = newChrome || null;

    if (oldChrome?.root) {
      this.chromeOldRoot = oldChrome.root;
      gsap.set(oldChrome.root, { pointerEvents: 'none' });
      this.chromeTweens.push(
        gsap.to(oldChrome.root, {
          opacity: 0,
          y: this.reducedMotion ? 0 : -6,
          duration: this.reducedMotion ? 0.16 : 0.38,
          ease: 'power1.in',
        }),
      );
    }

    if (newChrome?.root) {
      gsap.set(newChrome.root, {
        opacity: 0,
        y: this.reducedMotion ? 0 : 6,
        pointerEvents: 'none',
      });
      this.chromeTweens.push(
        gsap.to(newChrome.root, {
          opacity: 1,
          y: 0,
          duration: this.reducedMotion ? 0.18 : 0.55,
          delay: this.reducedMotion ? 0 : 0.18 + delay,
          ease: 'power2.out',
        }),
      );
    }
  }

  killChromeTweens() {
    for (const tween of this.chromeTweens) {
      tween.kill();
    }
    this.chromeTweens = [];
  }

  finishChrome() {
    this.killChromeTweens();
    if (this.chromeOldRoot?.remove) this.chromeOldRoot.remove();
    this.chromeOldRoot = null;
    if (this.currentChrome?.root) {
      gsap.set(this.currentChrome.root, {
        opacity: 1,
        y: 0,
        pointerEvents: 'none',
        display: '',
      });
    }
  }

  callEnter(state) {
    const fn = state.step.enter || state.scene.enter;
    if (typeof fn === 'function') fn(this.contextFor(state));
  }

  callExit(state, ctx = this.contextFor(state)) {
    const fn = state.step.exit || state.scene.exit;
    if (typeof fn === 'function') fn(ctx);
  }

  ensureNode(id) {
    let node = this.nodes.get(id);
    if (node) return node;

    const group = createSvgElement('g', {
      class: 'object',
      'aria-hidden': 'true',
    });
    group.dataset.id = id;
    const hover = createSvgElement('g', { class: 'object-hover' });
    const rect = createSvgElement('rect', {
      class: 'object-shape',
      x: -0.5,
      y: -0.5,
      width: 1,
      height: 1,
      rx: DEFAULT_STATE.rx,
    });
    rect.style.display = 'block';
    hover.appendChild(rect);
    group.appendChild(hover);
    group.style.display = 'none';
    this.objectsLayer.appendChild(group);

    node = { id, node: group, group, hover, rect, visible: false };
    this.nodes.set(id, node);
    return node;
  }

  applyNodeState(node, state) {
    node.node.style.display = '';
    node.node.style.pointerEvents = '';
    node.visible = true;
    gsap.set(node.node, {
      x: state.x,
      y: state.y,
      rotation: state.rotation,
      opacity: state.opacity,
      transformOrigin: '0px 0px',
    });
    gsap.set(node.rect, {
      scaleX: state.w,
      scaleY: state.h,
      fill: state.fill,
      transformOrigin: '50% 50%',
    });
    node.rect.setAttribute('rx', String(state.rx));
  }

  hideNode(node) {
    node.node.style.display = 'none';
    node.node.style.pointerEvents = 'none';
    node.visible = false;
  }

  applyFinalLayout(layout) {
    for (const [id, node] of this.nodes) {
      if (!layout[id]) this.hideNode(node);
    }
    for (const [id, state] of Object.entries(layout)) {
      const node = this.ensureNode(id);
      this.applyNodeState(node, state);
    }
  }

  entryPoint(state, direction) {
    const margin = 50;
    switch (direction) {
      case 'right':
        return { x: this.width + margin + state.w / 2, y: state.y };
      case 'left':
        return { x: -margin - state.w / 2, y: state.y };
      case 'top':
        return { x: state.x, y: -margin - state.h / 2 };
      case 'down':
        return { x: state.x, y: this.height + margin + state.h / 2 };
      default:
        return { x: this.width + margin + state.w / 2, y: state.y };
    }
  }

  getTransitionConfig(state) {
    return {
      ...DEFAULT_TRANSITION,
      ...(state.scene.transition || {}),
      ...(state.step.transition || {}),
    };
  }

  startObjectTransition({ fromState, toState, fromLayout, toLayout, enterDelay = 0 }) {
    const common = [];
    const exiting = [];
    const entering = [];
    for (const id of Object.keys(fromLayout)) {
      if (toLayout[id]) common.push(id);
      else exiting.push(id);
    }
    for (const id of Object.keys(toLayout)) {
      if (!fromLayout[id]) entering.push(id);
    }

    const targetCfg = this.getTransitionConfig(toState);
    const sourceCfg = this.getTransitionConfig(fromState);
    const exitDirection = sourceCfg.exit;
    const enterDirection = targetCfg.enter;
    const duration = targetCfg.duration;
    const ease = targetCfg.ease;
    const stagger = targetCfg.stagger;

    const sortBy = (ids, layout) =>
      ids.sort((a, b) => {
        const left = layout[a];
        const right = layout[b];
        return left.x - right.x || left.y - right.y || a.localeCompare(b);
      });

    if (this.reducedMotion) {
      return this.startReducedTransition({
        common,
        exiting,
        entering,
        fromLayout,
        toLayout,
        exitDirection,
        enterDirection,
      });
    }

    sortBy(common, toLayout);
    sortBy(exiting, fromLayout);
    sortBy(entering, toLayout);

    const timeline = gsap.timeline({
      paused: true,
      onComplete: () => this.completeTransition(),
    });
    // Guarantees that even a chrome-only step has a readable beat.
    timeline.to({}, { duration: duration + enterDelay }, 0);

    const commonDelay = (index) =>
      common.length <= 1 ? 0 : (index / (common.length - 1)) * stagger;
    for (let index = 0; index < common.length; index += 1) {
      const id = common[index];
      const a = fromLayout[id];
      const b = toLayout[id];
      const node = this.ensureNode(id);
      if (statesEqual(a, b)) {
        this.applyNodeState(node, b);
        continue;
      }
      this.applyNodeState(node, a);
      const delay = commonDelay(index);
      timeline.to(
        node.node,
        {
          x: b.x,
          y: b.y,
          rotation: b.rotation,
          opacity: b.opacity,
          duration,
          ease,
        },
        delay,
      );
      timeline.to(
        node.rect,
        {
          scaleX: b.w,
          scaleY: b.h,
          fill: b.fill,
          duration,
          ease,
        },
        delay,
      );
    }

    const exitDelay = (index) =>
      exiting.length <= 1 ? 0 : (index / (exiting.length - 1)) * stagger;
    for (let index = 0; index < exiting.length; index += 1) {
      const id = exiting[index];
      const a = fromLayout[id];
      const node = this.ensureNode(id);
      this.applyNodeState(node, a);
      node.node.style.pointerEvents = 'none';
      const target = this.entryPoint(a, exitDirection);
      const delay = exitDelay(index);
      timeline.to(
        node.node,
        {
          x: target.x,
          y: target.y,
          opacity: 0,
          duration: duration * 0.92,
          ease,
        },
        delay,
      );
    }

    const enterStagger = (index) =>
      entering.length <= 1 ? 0 : (index / (entering.length - 1)) * stagger;
    for (let index = 0; index < entering.length; index += 1) {
      const id = entering[index];
      const b = toLayout[id];
      const node = this.ensureNode(id);
      const start = this.entryPoint(b, enterDirection);
      this.applyNodeState(node, { ...b, ...start, opacity: 0 });
      node.node.style.pointerEvents = '';
      const delay = enterDelay + enterStagger(index);
      timeline.to(
        node.node,
        {
          x: b.x,
          y: b.y,
          rotation: b.rotation,
          opacity: b.opacity,
          duration,
          ease,
        },
        delay,
      );
    }

    const transition = { timeline };
    return transition;
  }

  startReducedTransition({
    common,
    exiting,
    entering,
    fromLayout,
    toLayout,
    exitDirection,
    enterDirection,
  }) {
    const timeline = gsap.timeline({
      paused: true,
      onComplete: () => this.completeTransition(),
    });
    timeline.to({}, { duration: 0.18 }, 0);

    for (const id of common) {
      const node = this.ensureNode(id);
      this.applyNodeState(node, toLayout[id]);
    }

    for (const id of exiting) {
      const node = this.ensureNode(id);
      this.applyNodeState(node, fromLayout[id]);
      node.node.style.pointerEvents = 'none';
      timeline.to(
        node.node,
        { opacity: 0, duration: 0.16, ease: 'none' },
        0,
      );
    }

    for (const id of entering) {
      const node = this.ensureNode(id);
      this.applyNodeState(node, { ...toLayout[id], opacity: 0 });
      timeline.to(
        node.node,
        { opacity: toLayout[id].opacity, duration: 0.18, ease: 'none' },
        0,
      );
    }

    return { timeline };
  }
}
