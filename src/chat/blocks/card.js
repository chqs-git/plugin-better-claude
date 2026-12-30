import { el } from '../../lib/dom.js';
import { iconButton, setIcon } from '../../lib/icon.js';
import { expandable } from './overlay.js';

const LONG_PX = 540;
const FOLDED_PX = 432;
const RESET_MS = 1200;

const COPY = { icon: 'copy', label: 'Copy' };
const COPIED = { icon: 'check', label: 'Copied' };
const NOT_COPIED = { icon: 'close', label: 'Could not copy' };

function copyButton(text) {
  const button = iconButton('copy', COPY);
  button.onclick = async () => {
    const isCopied = await navigator.clipboard.writeText(text).then(() => true, () => false);
    setIcon(button, isCopied ? COPIED : NOT_COPIED);
    setTimeout(() => setIcon(button, COPY), RESET_MS);
  };
  return button;
}

// `text` is what the button copies.
export function createCard({ label, text, body }) {
  const content = el('div', {}, body);
  const clip = el('div', { className: 'clip' }, content);
  const fold = el('button', { type: 'button', className: 'fold', hidden: true });
  const head = el('div', { className: 'card-head' }, el('span', { textContent: label }), copyButton(text));
  const element = expandable(el('div', { className: 'card' }, head, clip, fold), head);
  let isLong = false;
  let isUnfolded = false;

  function draw() {
    const isFolded = isLong && !isUnfolded;
    clip.style.maxHeight = isFolded ? `${FOLDED_PX}px` : '';
    fold.hidden = !isLong;
    fold.textContent = isFolded ? 'Show more' : 'Show less';
    fold.ariaExpanded = String(!isFolded);
  }

  fold.onclick = () => {
    isUnfolded = !isUnfolded;
    draw();
  };
  const resized = new ResizeObserver(() => {
    // A pane out of sight has no sizes.
    if (!content.offsetHeight) return;
    isLong = content.offsetHeight > LONG_PX;
    draw();
  });
  resized.observe(content);
  return { element, end: () => resized.disconnect() };
}

export const problemNote = (text) => el('p', { className: 'problem', textContent: text });
