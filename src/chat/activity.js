import { el } from '../lib/dom.js';

const TICK_MS = 1000;

export function createActivity({ stop }) {
  const text = el('span', { className: 'doing' });
  const button = el('button', { type: 'button', className: 'stop', textContent: 'Stop (esc)', onclick: stop });
  const element = el('div', { className: 'activity', hidden: true }, text, button);
  let activity = null;
  let ticking;

  function tick() {
    const seconds = Math.max(0, Math.round((Date.now() - activity.since) / 1000));
    const tokens = activity.tokens ? ` · ${activity.tokens} tokens` : '';
    text.textContent = `${activity.verb}… ${seconds}s${tokens}`;
  }

  function end() {
    clearInterval(ticking);
    ticking = undefined;
  }

  return {
    element,
    draw(next) {
      activity = next;
      element.hidden = !activity;
      if (!activity) return end();
      ticking ??= setInterval(tick, TICK_MS);
      return tick();
    },
    end,
  };
}
