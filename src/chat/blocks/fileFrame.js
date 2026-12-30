import { el } from '../../lib/dom.js';
import { problemNote } from './card.js';

// Shows a file in a frame, and again at every change. `pageOf` gives the HTML for what the helper read.
export function fileFrame({ file, title, pageOf }, { files, openFrame }) {
  const body = el('div');
  let frame = null;
  let last = 0;

  async function draw(read) {
    last += 1;
    const turn = last;
    try {
      if (read.problem) throw new Error(read.problem);
      const html = await pageOf(read);
      if (turn !== last) return;
      const next = openFrame({ html, title });
      // Until the new page has said its own height, so that nothing jumps.
      if (frame) next.element.style.height = frame.element.style.height;
      body.replaceChildren(next.element);
      frame?.close();
      frame = next;
    } catch (error) {
      // A file that is just being written can be broken for a moment, so the last drawing stays.
      if (turn === last && !frame) body.replaceChildren(problemNote(error.message));
    }
  }

  const unwatch = files.watch(file, draw);
  return {
    body,
    end() {
      last += 1;
      unwatch();
      frame?.close();
    },
  };
}
