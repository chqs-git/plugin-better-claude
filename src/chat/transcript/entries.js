import { el } from '../../lib/dom.js';
import { imageOf } from '../images.js';
import { markdown } from './markdown.js';
import { toolCard } from './tools.js';

const builders = {
  user: ({ text, images }) => [text && el('p', { textContent: text }), ...images.map(imageOf)],
  text: ({ text }, blocks) => [markdown(text, blocks)],
  thinking: ({ text }) => [el('details', {}, el('summary', { textContent: 'Thinking' }), markdown(text))],
  tool: (entry, blocks) => [toolCard(entry, blocks)],
  note: ({ text }) => [el('p', { textContent: text })],
};

export const entryNode = (entry, blocks) => el('div', { className: `entry ${entry.type}` }, ...builders[entry.type](entry, blocks));
