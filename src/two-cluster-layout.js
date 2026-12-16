/**
 * TwoClusterLayout — два облака точек с нормальным распределением.
 * Как облако людей из блока Персоны, но для грамот.
 */

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(rand) {
  const u1 = rand() || 0.0001;
  const u2 = rand() || 0.0001;
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

// Cloud membership is fixed (seed → deterministic). All layouts below share
// the same assignment so the dots only move, never reshuffle.
export function assignClusters(two) {
  const privatePaths = [];
  const otherPaths = [];
  for (const [path, cluster] of two.points) {
    if (cluster === 'частное письмо') privatePaths.push(path);
    else otherPaths.push(path);
  }
  privatePaths.sort();
  otherPaths.sort();
  return { privatePaths, otherPaths };
}

export function buildTwoClusterLayout(ctx) {
  const { width, height } = ctx;
  const two = ctx.data.twoClusters;
  if (!two?.points?.length) return { layout: {}, chrome: null };

  const layout = {};
  const chromeElements = [];

  const mobile = width < 900;
  const visualLeft = mobile ? 0 : 500;
  const usableWidth = width - visualLeft;
  // Облака поменяны местами: частные письма — справа, остальные — слева.
  const cx1 = visualLeft + usableWidth * (mobile ? 0.68 : 0.72);
  const cx2 = visualLeft + usableWidth * (mobile ? 0.32 : 0.28);
  const cy = height * (mobile ? 0.33 : 0.45);
  // σ подгоняется под экран: ±3σ должны помещаться между краем сцены
  // и полосой подписей — иначе хвосты нормального распределения упираются
  // в границы и кламп сгребает точки в «грудку» у края.
  const labelStrip = 56; // две строки подписей под облаком
  const edge = 24;
  const sigmaY = Math.max(
    18,
    Math.min(
      height * (mobile ? 0.11 : 0.17),
      (cy - edge) / 3,
      (height - 16 - labelStrip - cy) / 3,
    ),
  );
  const sigmaXBase = usableWidth * (mobile ? 0.09 : 0.075);
  const sigmaXFor = (cx) =>
    Math.max(
      18,
      Math.min(sigmaXBase, (cx - (visualLeft + 30)) / 3, (width - 30 - cx) / 3),
    );

  const rand1 = mulberry32(20241221);
  const rand2 = mulberry32(20241222);
  const { privatePaths, otherPaths } = assignClusters(two);

  function place(paths, cx, fill, rand, sigmaX) {
    for (const path of paths) {
      const x = cx + gauss(rand) * sigmaX;
      const y = cy + gauss(rand) * sigmaY;
      layout[path] = {
        x: Math.max(10, Math.min(width - 10, x)),
        y: Math.max(10, Math.min(height - 10, y)),
        w: 6, h: 6, rx: 2.25,
        fill,
        opacity: 0.6, z: 0,
      };
    }
  }

  place(privatePaths, cx1, 'var(--cluster-private)', rand1, sigmaXFor(cx1));
  place(otherPaths, cx2, 'var(--cluster-other)', rand2, sigmaXFor(cx2));

  const countPrivate = privatePaths.length;
  const countOther = otherPaths.length;

  for (const [cluster, cx, count] of [
    ['частное письмо', cx1, countPrivate],
    ['все остальные жанры', cx2, countOther],
  ]) {
    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    label.setAttribute('x', cx);
    label.setAttribute('y', cy + sigmaY * 2.2 + 20);
    label.setAttribute('text-anchor', 'middle');
    label.setAttribute('font-size', '14');
    label.setAttribute('font-weight', '600');
    label.setAttribute('fill', cluster === 'частное письмо' ? 'var(--cluster-private)' : 'var(--cluster-other)');
    label.setAttribute('font-family', 'var(--font-body)');
    label.textContent = cluster;
    chromeElements.push(label);

    const nLabel = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    nLabel.setAttribute('x', cx);
    nLabel.setAttribute('y', cy + sigmaY * 2.2 + 36);
    nLabel.setAttribute('text-anchor', 'middle');
    nLabel.setAttribute('font-size', '12');
    nLabel.setAttribute('fill', 'var(--text-muted)');
    nLabel.setAttribute('font-family', 'var(--font-body)');
    nLabel.textContent = `${count} грамот`;
    chromeElements.push(nLabel);
  }

  return { layout, chrome: chromeElements };
}

/**
 * Merged cloud for the "first gramota" slide: both clusters fuse into one
 * round cloud; the square of gramota №1 is highlighted and enlarged.
 */
export function buildMergedCloudLayout(ctx, opts = {}) {
  const { width, height } = ctx;
  const two = ctx.data.twoClusters;
  if (!two?.points?.length) return { layout: {}, chrome: null };

  const layout = {};
  const { privatePaths, otherPaths } = assignClusters(two);
  const highlightFirst = opts.highlightFirst === true;

  const mobile = width < 900;
  const visualLeft = mobile ? 0 : 500;
  const usableWidth = width - visualLeft;
  const cx = visualLeft + usableWidth * 0.5;
  const cy = height * (mobile ? 0.35 : 0.48);
  // σ подгоняется под экран: ±3σ внутри границ — без «грудок» у краёв.
  const edge = 24;
  const sigmaY = Math.max(
    20,
    Math.min(height * (mobile ? 0.13 : 0.24), (cy - edge) / 3, (height - 24 - cy) / 3),
  );
  const sigmaX = Math.max(
    24,
    Math.min(
      usableWidth * (mobile ? 0.17 : 0.16),
      (cx - (visualLeft + 30)) / 3,
      (width - 30 - cx) / 3,
    ),
  );

  const rand = mulberry32(20241231);
  const all = [...privatePaths, ...otherPaths];

  for (const path of all) {
    const isOne = highlightFirst && path === '001';
    const x = cx + gauss(rand) * sigmaX;
    const y = cy + gauss(rand) * sigmaY;
    const size = isOne ? 21 : 6;
    layout[path] = {
      x: Math.max(10, Math.min(width - 10, x)),
      y: Math.max(10, Math.min(height - 10, y)),
      w: size,
      h: size,
      rx: isOne ? 4.5 : 2.25,
      fill: isOne ? 'var(--orange)' : 'var(--cluster-other)',
      opacity: isOne ? 1 : 0.55,
      z: isOne ? 10 : 0,
    };
  }

  return { layout, chrome: [] };
}
