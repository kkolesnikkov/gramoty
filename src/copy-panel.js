import { gsap } from 'gsap';
import { prefersReducedMotion } from './utils.js';

function contentKey(content) {
  if (content?.key) return String(content.key);
  return JSON.stringify(content, (_key, value) => {
    if (typeof value === 'function') return undefined;
    if (value instanceof Element) return value.outerHTML;
    return value;
  });
}

function appendParagraphs(parent, body) {
  if (!body) return;
  const items = Array.isArray(body) ? body : [body];
  for (const item of items) {
    if (item === null || item === undefined || item === '') continue;
    if (typeof item === 'object' && item.list) {
      // Заметки с подзаголовками: <b>№ N</b> + текст под ним.
      for (const note of item.list) {
        if (!note?.text) continue;
        const p = document.createElement('p');
        p.className = 'copy-note';
        const head = document.createElement('b');
        head.textContent = note.head || '';
        p.appendChild(head);
        p.appendChild(document.createTextNode(note.text));
        parent.appendChild(p);
      }
      continue;
    }
    if (typeof item === 'object' && item.image) {
      const image = document.createElement('img');
      image.className = 'copy-image';
      image.src = item.image.src;
      image.alt = item.image.alt || '';
      image.loading = 'lazy';
      parent.appendChild(image);
      if (item.image.caption) {
        const caption = document.createElement('p');
        caption.className = 'copy-image-caption';
        caption.textContent = item.image.caption;
        parent.appendChild(caption);
      }
      continue;
    }
    const paragraph = document.createElement('p');
    if (typeof item === 'string') {
      paragraph.textContent = item;
    } else {
      paragraph.textContent = item.text ?? '';
      if (item.className) paragraph.className = item.className;
    }
    parent.appendChild(paragraph);
  }
}

function createLink({ label, href }) {
  const link = document.createElement('a');
  link.className = 'copy-link';
  link.textContent = label;
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function createCopyElement(content) {
  const article = document.createElement('article');
  article.className = 'copy-content';

  if (content.kicker) {
    const kicker = document.createElement('p');
    kicker.className = 'copy-kicker';
    kicker.textContent = content.kicker;
    article.appendChild(kicker);
  }

  if (content.title) {
    const title = document.createElement(content.titleTag === 'h1' ? 'h1' : 'h2');
    title.className = 'copy-title';
    title.textContent = content.title;
    article.appendChild(title);
    // Дубль заголовка хибаной в all caps (для скринридеров скрыт).
    const echo = document.createElement('p');
    echo.className = 'copy-title-echo';
    echo.setAttribute('aria-hidden', 'true');
    echo.textContent = content.title;
    article.appendChild(echo);
  }

  if (content.subtitle) {
    const subtitle = document.createElement('p');
    subtitle.className = 'copy-subtitle';
    subtitle.textContent = content.subtitle;
    article.appendChild(subtitle);
  }

  if (content.body) {
    const body = document.createElement('div');
    body.className = 'copy-body';
    appendParagraphs(body, content.body);
    if (body.childElementCount) article.appendChild(body);
  }

  if (content.links?.length) {
    const links = document.createElement('div');
    links.className = 'copy-links';
    for (const link of content.links) {
      if (!link?.href || !link?.label) continue;
      links.appendChild(createLink(link));
    }
    if (links.childElementCount) article.appendChild(links);
  }

  if (content.actions?.length) {
    const actions = document.createElement('div');
    actions.className = 'copy-actions';
    for (const action of content.actions) {
      if (!action?.label) continue;
      let control;
      if (action.href) {
        control = document.createElement('a');
        control.href = action.href;
        if (action.external !== false) {
          control.target = '_blank';
          control.rel = 'noopener noreferrer';
        }
      } else {
        control = document.createElement('button');
        control.type = 'button';
        if (typeof action.onClick === 'function') {
          control.addEventListener('click', action.onClick);
        }
      }
      control.className = `copy-action${action.primary ? ' copy-action--primary' : ''}`;
      control.textContent = action.label;
      actions.appendChild(control);
    }
    if (actions.childElementCount) article.appendChild(actions);
  }

  if (content.hint) {
    const hint = document.createElement('p');
    hint.className = 'copy-hint';
    hint.textContent = content.hint;
    article.appendChild(hint);
  }

  if (content.credit) {
    const credit = document.createElement('p');
    credit.className = 'copy-credit';
    credit.textContent = content.credit;
    article.appendChild(credit);
  }

  article.dataset.copyKey = contentKey(content);
  return article;
}

function createCopyBlock(content) {
  // Блок анимации: основная карточка + вторая карточка-заметка под ней.
  const stack = document.createElement('div');
  stack.className = 'copy-stack';
  stack.appendChild(createCopyElement(content));
  if (content.notes?.length) {
    const aside = createCopyElement({ body: [{ list: content.notes }] });
    aside.classList.add('copy-content--notes');
    stack.appendChild(aside);
  }
  return stack;
}

export class CopyPanel {
  constructor(element) {
    this.element = element;
    this.current = null;
    this.previous = null;
    this.currentKey = null;
    this.placement = 'left';
    this.timeline = null;
    this.reducedMotion = prefersReducedMotion();

    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    media.addEventListener?.('change', (event) => {
      this.reducedMotion = event.matches;
    });
  }

  setPlacement(placement) {
    this.placement = placement || 'left';
    this.element.dataset.placement = this.placement;
  }

  set(content, { animate = true, delay = 0 } = {}) {
    if (!content) {
      this.finish();
      this.current?.remove();
      this.current = null;
      this.currentKey = null;
      this.element.dataset.placement = this.placement;
      return;
    }

    const key = contentKey(content);
    const placement = content.placement || 'left';
    if (this.current && key === this.currentKey && placement === this.placement) {
      this.finish();
      return;
    }

    if (this.timeline) this.finish();

    const next = createCopyBlock(content);
    const old = this.current;

    this.setPlacement(placement);

    if (!old) {
      this.element.appendChild(next);
      this.current = next;
      this.currentKey = key;
      gsap.set(next, { opacity: 1, x: 0 });
      return;
    }

    if (!animate || this.reducedMotion) {
      old.remove();
      this.element.appendChild(next);
      this.current = next;
      this.currentKey = key;
      gsap.set(next, { opacity: 1, x: 0 });
      return;
    }

    old.setAttribute('aria-hidden', 'true');
    old.style.pointerEvents = 'none';
    next.setAttribute('aria-hidden', 'false');
    this.element.appendChild(next);

    this.current = next;
    this.currentKey = key;
    this.previous = old;

    gsap.set(next, { opacity: 0, x: 30 });
    const duration = this.reducedMotion ? 0.15 : 0.5;
    this.timeline = gsap
      .timeline({
        onComplete: () => {
          old.remove();
          this.previous = null;
          this.timeline = null;
        },
      })
      .to(old, { opacity: 0, x: -40, duration: duration * 0.6, ease: 'power2.in' }, 0)
      .to(
        next,
        { opacity: 1, x: 0, duration: duration * 0.8, ease: 'power2.out' },
        duration * 0.5 + delay,
      );
  }

  finish() {
    if (this.timeline) {
      this.timeline.kill();
      this.timeline = null;
    }
    if (this.previous) {
      this.previous.remove();
      this.previous = null;
    }
    if (this.current) {
      this.current.setAttribute('aria-hidden', 'false');
      this.current.style.pointerEvents = '';
      gsap.set(this.current, { opacity: 1, x: 0 });
    }
  }
}
