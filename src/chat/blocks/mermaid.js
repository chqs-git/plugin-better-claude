import { el } from '../../lib/dom.js';
import { loadScript } from '../../lib/script.js';
import { problemNote } from './card.js';
import { mermaidVariables, themePalette } from './palette.js';

let drawings = 0;

export async function drawMermaid(source, palette) {
  // Of two copies only the first is used, and a reload of the plugin would add another.
  if (!window.mermaid) await loadScript('vendor/mermaid.min.js');
  drawings += 1;
  const config = {
    securityLevel: 'strict',
    theme: 'base',
    fontFamily: 'system-ui, sans-serif',
    themeVariables: mermaidVariables(palette),
  };
  return (await window.mermaid.render(`better-claude-${drawings}`, source, { config })).svg;
}

export function mermaidBlock({ text }) {
  const body = el('div', { className: 'mermaid-drawing' });
  let last = 0;

  async function draw() {
    last += 1;
    const turn = last;
    try {
      const svg = await drawMermaid(text, themePalette());
      // Mermaid escapes the text of the diagram, and `strict` leaves out what could run.
      if (turn === last) body.innerHTML = svg;
    } catch (error) {
      if (turn === last) body.replaceChildren(problemNote(error.message), el('pre', {}, el('code', { textContent: text })));
    }
  }
  draw();
  return { label: 'mermaid', body, restyle: draw };
}
