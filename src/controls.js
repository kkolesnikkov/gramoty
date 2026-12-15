import { isEditableTarget, isInteractiveTarget } from './utils.js';

export function bindKeyboard({ onNext, onPrev, onEscape }) {
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (isEditableTarget(event.target)) return;

    const { key } = event;

    if (key === 'Escape') {
      onEscape?.();
      return;
    }

    if (key === ' ' || key === 'Spacebar') {
      // If a control is focused, Space should activate that control instead
      // of silently advancing the story.
      if (isInteractiveTarget(event.target)) return;
      event.preventDefault();
      onNext();
      return;
    }

    if (key === 'ArrowRight' || key === 'PageDown') {
      event.preventDefault();
      onNext();
      return;
    }

    if (key === 'ArrowLeft' || key === 'PageUp') {
      event.preventDefault();
      onPrev();
    }
  });
}

export function bindSwipe({ element, onNext, onPrev }) {
  let start = null;

  element.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse') return;
    if (!event.isPrimary) return;
    if (isInteractiveTarget(event.target)) return;
    start = {
      x: event.clientX,
      y: event.clientY,
      time: performance.now(),
      pointerId: event.pointerId,
    };
  });

  element.addEventListener('pointerup', (event) => {
    if (!start || start.pointerId !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const elapsed = performance.now() - start.time;
    start = null;

    if (elapsed > 900) return;
    if (Math.abs(dx) < 48) return;
    if (Math.abs(dx) < Math.abs(dy) * 1.4) return;
    if (dx < 0) onNext();
    else onPrev();
  });

  element.addEventListener('pointercancel', () => {
    start = null;
  });
}
