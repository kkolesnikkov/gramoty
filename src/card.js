/**
 * Birch-bark document card — a reusable component with three modes.
 *
 *    big    (full readable card: birch texture, translation, image)
 *    small  (compact preview: number, genre, 1-2 lines, date)
 *    square (coloured dot on a graph)
 *
 * All three modes share the same DOM structure; the card morphs between them
 * via CSS class + inline styles, so GSAP can animate the transform.
 */

import { stripTags, plainTextOrPlaceholder, resolveImageUrls } from './utils.js';

export function cardComponent({ data, texts }) {
  let currentDocId = null;
  let currentMode = 'square';

  /* ── DOM tree ─────────────────────────────────────── */
  const box = document.createElement('div');
  box.className = 'card';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', '');
  box.hidden = true;

  const inner = document.createElement('div');
  inner.className = 'card__inner';
  box.appendChild(inner);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'card__close';
  closeBtn.setAttribute('aria-label', 'Закрыть');
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', () => hide());
  inner.appendChild(closeBtn);

  const header = document.createElement('div');
  header.className = 'card__header';
  inner.appendChild(header);

  const imgWrap = document.createElement('div');
  imgWrap.className = 'card__image-wrap';
  inner.appendChild(imgWrap);

  const img = document.createElement('img');
  img.className = 'card__image';
  img.alt = '';
  img.loading = 'lazy';
  img.decoding = 'async';
  imgWrap.appendChild(img);

  const body = document.createElement('div');
  body.className = 'card__body';
  inner.appendChild(body);

  const textBlock = document.createElement('div');
  textBlock.className = 'card__text';
  body.appendChild(textBlock);

  const translationBlock = document.createElement('div');
  translationBlock.className = 'card__translation';
  body.appendChild(translationBlock);

  const metaBlock = document.createElement('div');
  metaBlock.className = 'card__meta';
  body.appendChild(metaBlock);

  const linkBlock = document.createElement('div');
  linkBlock.className = 'card__link';
  body.appendChild(linkBlock);

  /* ── public API ──────────────────────────────────── */
  function mount(parent) {
    parent.appendChild(box);
  }

  function hide() {
    box.hidden = true;
  }

  function setDoc(docId) {
    currentDocId = docId;
    const doc = data.documentsById.get(docId);
    if (!doc) { renderNotFound(docId); return; }
    const docTexts = texts[docId];
    if (!docTexts) { renderNotFound(docId); return; }
    render(doc, docTexts);
  }

  /* ── rendering helpers ───────────────────────────── */
  function renderNotFound(docId) {
    box.setAttribute('aria-label', `Грамота № ${docId} — данные отсутствуют`);
    header.innerHTML = `<span class="card__number">№ ${docId}</span>`;
    imgWrap.style.display = 'none';
    textBlock.innerHTML = '<p class="card__missing">Данные отсутствуют</p>';
    translationBlock.style.display = 'none';
    metaBlock.textContent = '';
    linkBlock.textContent = '';
  }

  function render(doc, docTexts) {
    const number = doc.number;
    const town = doc.town;
    box.setAttribute('aria-label', `Грамота № ${number} — ${town}, ${doc.date}`);
    header.innerHTML = `
      <span class="card__number">№ ${number}</span>
      <span class="card__bullet">·</span>
      <span class="card__town">${town}</span>
      <span class="card__date">${doc.date}</span>
    `;

    const imageUrls = resolveImageUrls(doc);
    imgWrap.replaceChildren(img);
    img.style.display = '';
    img.alt = `Изображение грамоты № ${doc.number}`;

    // Прорись недоступна → блок с изображением просто скрывается.
    const tryImage = (index) => {
      if (index >= imageUrls.length) {
        imgWrap.style.display = 'none';
        return;
      }
      img.onerror = () => tryImage(index + 1);
      img.onload = () => {
        img.style.display = '';
        imgWrap.style.display = '';
      };
      img.src = imageUrls[index];
    };

    if (imageUrls.length) {
      imgWrap.style.display = '';
      tryImage(0);
    } else {
      imgWrap.style.display = 'none';
    }

    const ancient = docTexts[0] || '';
    const translation = docTexts[1] || null;

    textBlock.innerHTML = `
      <p class="card__ancient">${plainTextOrPlaceholder(ancient, '<i>текст не сохранился</i>')}</p>
    `;

    if (translation) {
      translationBlock.style.display = '';
      translationBlock.innerHTML = `
        <span class="card__section-label">Перевод</span>
        <p>${plainTextOrPlaceholder(translation, '')}</p>
      `;
    } else {
      translationBlock.style.display = 'none';
      translationBlock.textContent = '';
    }

    metaBlock.innerHTML = `
      <div class="card__meta-row">
        <span class="card__meta-label">Жанр:</span>
        <span>${doc.genres?.join(', ') || doc.genre || '—'}</span>
      </div>
      <div class="card__meta-row">
        <span class="card__meta-label">Раскоп:</span>
        <span>${doc.excavation || '—'}</span>
      </div>
      <div class="card__meta-row">
        <span class="card__meta-label">Город:</span>
        <span>${doc.town}</span>
      </div>
      <div class="card__meta-row">
        <span class="card__meta-label">Сохранность:</span>
        <span>${doc.state || '—'}</span>
      </div>
    `;

    linkBlock.innerHTML = `
      <a class="card__ext-link" href="${doc.link}" target="_blank" rel="noopener noreferrer">
        Открыть на gramoty.ru
      </a>
    `;
  }

  function setMode(mode, opts = {}) {
    currentMode = mode;
    box.classList.remove('card--big', 'card--small', 'card--square');

    if (mode === 'big') {
      box.classList.add('card--big');
      box.hidden = false;
      closeBtn.style.display = '';
      // Drop any leftover inline placement from a previous slide so the CSS
      // default (or the host page) decides where the card opens.
      box.style.left = '';
      box.style.top = '';
      box.style.maxHeight = '';
      if (opts.focus) closeBtn.focus({ preventScroll: true });
    } else if (mode === 'small') {
      box.classList.add('card--small');
      box.hidden = false;
      closeBtn.style.display = 'none';
    } else {
      box.classList.add('card--square');
      box.hidden = true;
      closeBtn.style.display = 'none';
    }
  }

  /* ── accessors ───────────────────────────────────── */
  function getDocId() { return currentDocId; }
  function getMode() { return currentMode; }
  function isVisible() { return !box.hidden; }

  return { mount, setDoc, setMode, hide, getDocId, getMode, isVisible, element: box };
}
