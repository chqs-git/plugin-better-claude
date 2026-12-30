import { el } from '../lib/dom.js';

// The API refuses pictures that are too large, and then every later message of the session too.
const MOST_PIXELS = 1568;
const MOST_CHARACTERS = 4_000_000;

async function draw(blob, canvas) {
  const picture = await createImageBitmap(blob);
  const scale = Math.min(1, MOST_PIXELS / Math.max(picture.width, picture.height));
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
}

function encode(canvas) {
  const png = canvas.toDataURL('image/png');
  const address = png.length <= MOST_CHARACTERS ? png : canvas.toDataURL('image/jpeg', 0.85);
  const [, type, data] = /^data:(.*?);base64,(.*)$/s.exec(address);
  return { type: 'base64', media_type: type, data };
}

// On a canvas, since the app's page may not load pictures from data.
export async function readImage(blob) {
  const canvas = el('canvas', { role: 'img', ariaLabel: 'Attached image' });
  await draw(blob, canvas);
  return { canvas, source: encode(canvas) };
}

export const bytesOf = (data) => Uint8Array.from(atob(data), (character) => character.charCodeAt(0));

export function imageOf({ media_type: type, data }) {
  const canvas = el('canvas', { role: 'img', ariaLabel: 'Image' });
  draw(new Blob([bytesOf(data)], { type }), canvas).catch(() => canvas.replaceWith('[image]'));
  return canvas;
}
