/**
 * Rare-genre cluster scene: deterministic, compact 6×6 cloud on the right of
 * the annotation. Layout and chrome share the same calculated centres.
 *
 * Clicking (or pressing Enter on) a cluster dims the others and asks the host
 * page — via the onCluster callback — to show up to three document cards
 * around the cluster. A second click on the same cluster clears the selection.
 */

export const FEATURED_RARE_DOCS = {
  'иконопись': '915i',
  'дразнилка': '046',
  'загадка': '010',
  'календарная запись': '913',
  'заговор': '1022',
};

function hashString(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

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

function shuffle(array, random) {
  for (let i = array.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

function wrapGenre(name, maxChars = 17) {
  const words = name.split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length <= maxChars || !line) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function pluralDocs(count) {
  if (count % 10 === 1 && count % 100 !== 11) return 'грамота';
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'грамоты';
  return 'грамот';
}

export function buildRareScene(ctx, { onCluster, onClusterClear, featuredDocs = FEATURED_RARE_DOCS } = {}) {
  const rare = ctx.data.rareClusters;
  if (!rare?.points?.length || !rare?.genres?.length) {
    return { layout: {}, chrome: null };
  }

  const { width, height } = ctx;
  // The annotation sits on the left on desktop; keep the cloud on the right.
  const mobile = width < 900;
  const visualLeft = mobile ? 16 : 500;
  const marginLeft = visualLeft + (mobile ? 10 : 50);
  const marginRight = mobile ? 16 : 60;
  const marginTop = mobile ? 116 : 62;
  const marginBottom = mobile ? 268 : 62;
  const cols = 6;
  const rows = 6;
  const areaW = width - marginLeft - marginRight;
  const areaH = height - marginTop - marginBottom;
  const cellW = areaW / cols;
  const cellH = areaH / rows;

  const cells = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) cells.push({ col, row });
  }
  shuffle(cells, mulberry32(20250101));

  const centers = new Map();
  rare.genres.forEach((genre, index) => {
    const cell = cells[index];
    const random = mulberry32(hashString(genre.name));
    const cx =
      marginLeft + (cell.col + 0.5) * cellW + (random() - 0.5) * cellW * 0.28;
    const cy =
      marginTop + (cell.row + 0.5) * cellH + (random() - 0.5) * cellH * 0.26;
    centers.set(genre.name, { x: cx, y: cy });
  });

  const byGenre = new Map();
  for (const [path, genre] of rare.points) {
    if (!byGenre.has(genre)) byGenre.set(genre, []);
    const list = byGenre.get(genre);
    if (!list.includes(path)) list.push(path);
  }

  const layout = {};
  for (const [genre, paths] of byGenre) {
    const center = centers.get(genre);
    const sorted = [...paths].sort();
    const radius = 9 + sorted.length * 1.6;
    sorted.forEach((path, index) => {
      const random = mulberry32(hashString(`${path}|${genre}`));
      const angle = (index / sorted.length) * Math.PI * 2 + random() * 0.4;
      const distance = radius * (0.55 + random() * 0.45);
      layout[path] = {
        x: center.x + Math.cos(angle) * distance,
        y: center.y + Math.sin(angle) * distance,
        w: 11,
        h: 11,
        rx: 5.5,
        fill: 'var(--accent-gold)',
        opacity: 0.92,
        z: 0,
      };
    });
  }

  const elements = [];

  function clearSelection() {
    document.querySelectorAll('.is-cluster-dim').forEach((node) => {
      node.classList.remove('is-cluster-dim');
    });
    document.querySelectorAll('[data-cluster][data-active]').forEach((node) => {
      node.removeAttribute('data-active');
    });
  }

  rare.genres.forEach((genre) => {
    const center = centers.get(genre.name);
    const lines = wrapGenre(genre.name);
    const labelBaseY = center.y + 27;
    lines.forEach((line, index) => {
      const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      label.setAttribute('x', center.x);
      label.setAttribute('y', labelBaseY + index * 14);
      label.setAttribute('text-anchor', 'middle');
      label.setAttribute('font-size', '13');
      label.setAttribute('font-weight', '600');
      label.setAttribute('fill', 'var(--text-primary)');
      label.setAttribute('font-family', 'var(--font-body)');
      label.setAttribute('data-cluster-label', genre.name);
      label.textContent = line;
      elements.push(label);
    });

    const paths = byGenre.get(genre.name) || [];
    const clickArea = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    const areaHeight = Math.max(44, 20 + lines.length * 14 + 18);
    clickArea.setAttribute('x', center.x - Math.max(38, cellW * 0.33));
    clickArea.setAttribute('y', center.y - 22);
    clickArea.setAttribute('width', Math.max(76, cellW * 0.66));
    clickArea.setAttribute('height', areaHeight);
    clickArea.setAttribute('fill', 'none');
    clickArea.setAttribute('pointer-events', 'all');
    clickArea.setAttribute('cursor', 'pointer');
    clickArea.setAttribute('data-cluster', genre.name);
    clickArea.setAttribute('tabindex', '0');
    clickArea.setAttribute('role', 'button');
    clickArea.setAttribute(
      'aria-label',
      `${genre.name}: ${paths.length} ${pluralDocs(paths.length)} — показать грамоты`,
    );

    const activate = () => {
      const wasActive = clickArea.getAttribute('data-active') === '1';
      clearSelection();
      if (wasActive) {
        if (typeof onClusterClear === 'function') onClusterClear();
        return;
      }
      clickArea.setAttribute('data-active', '1');

      const selectedPaths = new Set(paths);

      document.querySelectorAll('[data-cluster]').forEach((node) => {
        if (node.getAttribute('data-cluster') !== genre.name) {
          node.classList.add('is-cluster-dim');
        }
      });
      document.querySelectorAll('[data-cluster-label]').forEach((node) => {
        if (node.getAttribute('data-cluster-label') !== genre.name) {
          node.classList.add('is-cluster-dim');
        }
      });
      document.querySelectorAll('.object').forEach((node) => {
        if (node.style.display === 'none') return;
        if (!selectedPaths.has(node.dataset.id)) node.classList.add('is-cluster-dim');
      });

      if (typeof onCluster === 'function') {
        // Featured document first, then the rest in stable order — up to three
        // cards are shown around the cluster by the host page.
        const featured = featuredDocs[genre.name];
        const ordered = [featured, ...paths.filter((p) => p !== featured)].filter(Boolean);
        onCluster(ordered, { x: center.x, y: center.y });
      }
    };

    clickArea.addEventListener('click', activate);

    clickArea.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        activate();
      }
    });
    elements.push(clickArea);
  });

  return { layout, chrome: elements, clearDim: clearSelection };
}
