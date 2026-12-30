import { el } from './dom.js';

const SVG = 'http://www.w3.org/2000/svg';

// From Lucide: ISC License, © Lucide Icons and Contributors.
const PATHS = {
  check: 'M20 6 9 17l-5-5',
  close: 'M18 6 6 18M6 6l12 12',
  copy: 'M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2zM4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2',
  open: 'M15 3h6v6M21 3l-7 7M3 21l7-7M9 21H3v-6',
};

function drawing(name) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}

export function setIcon(button, { icon, label, shortcut }) {
  button.replaceChildren(drawing(icon));
  button.ariaLabel = label;
  button.title = shortcut ? `${label} (${shortcut})` : label;
}

export function iconButton(className, look) {
  const button = el('button', { type: 'button', className: `icon-action ${className}` });
  setIcon(button, look);
  return button;
}
