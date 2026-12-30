import { fileFrame } from './fileFrame.js';

const TYPES = { svg: 'image/svg+xml', jpg: 'image/jpeg' };
const STYLE = '<style>body { margin: var(--space-m); } img { display: block; max-width: 100%; }</style>';

// In a frame, since the app's own page may not load pictures from data.
function pageOf(file, data) {
  if (!data) throw new Error(`${file} is not an image.`);
  const kind = file.split('.').pop().toLowerCase();
  return `${STYLE}<img src="data:${TYPES[kind] ?? `image/${kind}`};base64,${data}">`;
}

export function imageBlock({ file, alt }, tools) {
  return { label: alt || file, ...fileFrame({ file, title: alt || file, pageOf: ({ data }) => pageOf(file, data) }, tools) };
}
