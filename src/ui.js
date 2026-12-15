import { clamp } from './utils.js';

export class StoryUI {
  constructor({ engine, progressElement, prevButton, nextButton, groupLabels, onNavigate }) {
    this.engine = engine;
    this.progressElement = progressElement;
    this.prevButton = prevButton;
    this.nextButton = nextButton;
    this.groupLabels = groupLabels || {};
    this.onNavigate = onNavigate;
    this.progressButtons = new Map();
    this.slideIndicator = null;

    this.build();
    this.bind();
  }

  build() {
    this.progressElement.replaceChildren();
    const groups = this.engine.getGroupStarts();

    for (const group of groups) {
      const label = this.groupLabels[group.id] || group.label || group.id;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'progress-step';
      button.dataset.group = group.id;
      button.setAttribute('aria-label', `Перейти к разделу «${label}»`);
      button.title = label;

      const dot = document.createElement('span');
      dot.className = 'progress-step__dot';
      dot.setAttribute('aria-hidden', 'true');

      const text = document.createElement('span');
      text.className = 'progress-step__label';
      text.textContent = label;

      button.append(dot, text);
      button.addEventListener('click', () => {
        this.onNavigate(group.firstIndex);
      });
      this.progressElement.appendChild(button);
      this.progressButtons.set(group.id, button);
    }

    // A small, unobtrusive slide counter is useful when deep-linking and
    // when the reader wants to know how much is left.
    this.slideIndicator = document.createElement('span');
    this.slideIndicator.className = 'progress-counter';
    this.progressElement.appendChild(this.slideIndicator);
  }

  bind() {
    this.prevButton.addEventListener('click', () => {
      this.onNavigate(this.engine.currentIndex - 1);
    });
    this.nextButton.addEventListener('click', () => {
      this.onNavigate(this.engine.currentIndex + 1);
    });
  }

  update(info) {
    const state = info.state;
    if (!state) return;

    for (const [groupId, button] of this.progressButtons) {
      const active = groupId === state.group;
      button.classList.toggle('is-active', active);
      if (active) {
        button.setAttribute('aria-current', 'step');
      } else {
        button.removeAttribute('aria-current');
      }
    }

    this.prevButton.disabled = info.targetIndex <= 0;
    this.nextButton.disabled = info.targetIndex >= info.count - 1;

    const label = this.groupLabels[state.group] || state.groupLabel || '';
    this.engine?.svg?.parentElement?.setAttribute(
      'data-current-group',
      state.group,
    );
    if (this.slideIndicator) {
      this.slideIndicator.textContent = `${info.index + 1} / ${info.count}`;
      this.slideIndicator.setAttribute(
        'aria-label',
        `Слайд ${info.index + 1} из ${info.count}${label ? `, раздел «${label}»` : ''}`,
      );
    }
  }

  goToIndex(index) {
    this.onNavigate(clamp(index, 0, this.engine.getStateCount() - 1));
  }
}
