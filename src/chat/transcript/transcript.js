import { el } from '../../lib/dom.js';
import { hasOpenBlock } from '../blocks/overlay.js';
import { entryNode } from './entries.js';
import { createMarkdown } from './markdown.js';

const SAVE_PLACE_MS = 500;
const END_PX = 8;

// `place` is an entry and how far the view is scrolled past its top, or null at the end, which is then followed.
export function createTranscript({ place, savePlace, blocks }) {
  const list = el('div', { className: 'entries' });
  const live = createMarkdown();
  const liveEntry = el('div', { className: 'entry text live', hidden: true }, live.element);
  const element = el('div', { className: 'transcript', role: 'log', tabIndex: -1 }, list, liveEntry);
  let shown = [];
  let latest = [];
  let saving;
  let ownTop = null;

  const isAtEnd = () => element.scrollHeight - element.scrollTop - element.clientHeight <= END_PX;

  // Relative to a finished entry, as the reply being written has no id yet.
  function topPlace() {
    const top = element.scrollTop;
    // Notes of this page alone have no id either, and are gone after a restart.
    const lasting = shown.filter(({ entry }) => entry.id !== null);
    const at = lasting.findLast(({ node }) => node.offsetTop <= top) ?? lasting[0];
    return at ? { entry: at.entry.id, offset: Math.round(top - at.node.offsetTop) } : null;
  }

  const placeNow = () => (isAtEnd() ? null : topPlace());

  function moveToPlace() {
    const at = place && shown.find(({ entry }) => entry.id === place.entry);
    const top = at ? at.node.offsetTop + place.offset : element.scrollHeight;
    // Setting it stops a scroll that is under way.
    if (Math.abs(element.scrollTop - top) < 1) return;
    element.scrollTop = top;
    ownTop = element.scrollTop;
  }

  function keepPlace(next) {
    if (next?.entry === place?.entry && next?.offset === place?.offset) return;
    place = next;
    clearTimeout(saving);
    saving = setTimeout(() => savePlace(place), SAVE_PLACE_MS);
  }

  // A hidden pane has no sizes, and would always seem to be at the end. An open block leaves a gap.
  function rememberPlace() {
    if (element.clientHeight && !hasOpenBlock(element)) keepPlace(placeNow());
  }

  element.addEventListener('scroll', () => {
    // Not the user's. What grew since it was set would make it seem scrolled away from the end.
    const isOwn = element.scrollTop === ownTop;
    ownTop = null;
    if (!isOwn) rememberPlace();
  });
  // What was just unfolded stays in view, also at the end.
  element.addEventListener('click', ({ target }) => {
    if (target.closest('summary, .fold') && !target.closest('.expand') && !hasOpenBlock(element)) place = topPlace();
  });
  element.addEventListener('toggle', rememberPlace, true);
  // A pane loses its scroll position while its tab is not shown.
  const resized = new ResizeObserver(moveToPlace);
  resized.observe(element);
  const frameHeights = new WeakMap();

  function measureFrames() {
    for (const frame of list.querySelectorAll('iframe')) if (frame.offsetHeight) frameHeights.set(frame, frame.offsetHeight);
  }

  // A press in a frame is not heard here. A frame that has the keyboard and changes its height was most likely pressed.
  function hasPressedFrameChanged() {
    const pressed = document.activeElement;
    const before = list.contains(pressed) ? frameHeights.get(pressed) : undefined;
    measureFrames();
    return before !== undefined && before !== frameHeights.get(pressed);
  }

  // Frames and diagrams get their height late, also those above what is read.
  const grown = new ResizeObserver(() => {
    if (hasOpenBlock(element)) return;
    if (hasPressedFrameChanged()) place ??= topPlace();
    moveToPlace();
  });
  grown.observe(list);
  grown.observe(liveEntry);

  function remove(node, ...next) {
    blocks.endIn(node);
    node.replaceWith(...next);
  }

  function drawEntries(entries) {
    latest = entries;
    const next = entries.map((entry, index) => {
      const before = shown[index];
      if (before?.entry === entry) return before;
      // Taking its node away would close the block. It is drawn when the user has closed it.
      if (before?.entry.id === entry.id && hasOpenBlock(before.node)) return before;
      const node = entryNode(entry, blocks);
      if (before) remove(before.node, node);
      else list.append(node);
      return { entry, node };
    });
    for (const { node } of shown.slice(entries.length)) remove(node);
    shown = next;
  }

  return {
    element,
    draw({ entries, live: text }) {
      drawEntries(entries);
      liveEntry.hidden = !text;
      live.update(text);
      if (!place) moveToPlace();
    },
    follow() {
      keepPlace(null);
      moveToPlace();
    },
    // After a block was open, which leaves a gap in the page and holds back its changes.
    catchUp() {
      drawEntries(latest);
      measureFrames();
      moveToPlace();
    },
    end() {
      clearTimeout(saving);
      resized.disconnect();
      grown.disconnect();
    },
  };
}
