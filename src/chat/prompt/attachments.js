import { el } from '../../lib/dom.js';
import { readImage } from '../images.js';

export function createAttachments({ tell }) {
  const element = el('div', { className: 'attachments', hidden: true });
  let images = [];
  let reading = Promise.resolve();

  function set(next) {
    images = next;
    element.hidden = !images.length;
    element.replaceChildren(...images.map((image) => el('button', {
      type: 'button', title: 'Remove this image', ariaLabel: 'Remove this image',
      onclick: () => set(images.filter((other) => other !== image)),
    }, image.canvas)));
  }

  return {
    element,
    add(blob) {
      reading = reading.then(async () => set([...images, await readImage(blob)])).catch(tell);
    },
    isEmpty: () => !images.length,
    // Waits for what was only just pasted.
    async take() {
      await reading;
      const taken = images;
      set([]);
      return taken;
    },
    putBack: (taken) => set([...taken, ...images]),
  };
}
