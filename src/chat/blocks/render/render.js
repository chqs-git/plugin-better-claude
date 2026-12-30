import { KIT_SCRIPT } from './script.js';
import { KIT_STYLE } from './style.js';

// The kit comes first: a tag that the page leaves open would swallow it.
const pageOf = (html) => `<style>${KIT_STYLE}</style><script>${KIT_SCRIPT}</script>${html}`;

export function renderBlock({ text }, { openFrame }) {
  const frame = openFrame({ html: pageOf(text), title: 'Rendered by Claude' });
  return { label: 'render', body: frame.element, end: frame.close };
}
