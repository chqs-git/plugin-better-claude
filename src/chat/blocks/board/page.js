import { bytesOf } from '../../images.js';
import { drawMermaid } from '../mermaid.js';
import { boardPalette } from '../palette.js';
import { cropOf } from './spec.js';

const DIAGRAM = /<pre class="diagram" data-colors="([^"]*)"[^>]*>([\s\S]*?)<\/pre>/g;
const CHARACTERS = { amp: '&', lt: '<', gt: '>', quot: '"' };
const FIT = '<style>svg { max-width: 100%; height: auto; }</style>';

const unescape = (text) => text.replace(/&(amp|lt|gt|quot);/g, (_, name) => CHARACTERS[name]);

// Quadro's renderer leaves mermaid as text. One that cannot be drawn stays that way.
async function drawDiagrams(html) {
  const drawn = await Promise.all([...html.matchAll(DIAGRAM)].map(([whole, colors, source]) => (
    drawMermaid(unescape(source), boardPalette(JSON.parse(unescape(colors)))).then((svg) => `<div class="diagram">${svg}</div>`, () => whole))));
  return html.replace(DIAGRAM, () => drawn.shift());
}

export async function boardPage({ text, images }, spec) {
  const { inlineImages, renderHtml } = await import('../../../vendor/quadro/board.mjs');
  if (text === undefined) throw new Error(`${spec.file} is not a .canvas file.`);
  const canvas = JSON.parse(text);
  const whole = await inlineImages(canvas, (file) => (Object.hasOwn(images, file) ? bytesOf(images[file]) : null));
  return await drawDiagrams(renderHtml(whole, cropOf(canvas, spec))) + FIT;
}
