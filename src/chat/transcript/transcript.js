import { el } from '../../lib/dom.js';
import { entryNode } from './entries.js';
import { createMarkdown } from './markdown.js';

const SAVE_PLACE_MS = 500;
const END_PX = 8;

// `place` is an entry and how far the view is scrolled past its top, or null at the end, which is then followed.
export function createTranscript({ place, openLink, savePlace }) {
  const list = el('div', { className: 'entries' });
  const live = createMarkdown();
  const liveEntry = el('div', { className: 'entry text live', hidden: true }, live.element);
  const element = el('div', { className: 'transcript', role: 'log', tabIndex: -1 }, list, liveEntry);
  let shown = [];
  let saving;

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
    element.scrollTop = at ? at.node.offsetTop + place.offset : element.scrollHeight;
  }

  function keepPlace(next) {
    if (next?.entry === place?.entry && next?.offset === place?.offset) return;
    place = next;
    clearTimeout(saving);
    saving = setTimeout(() => savePlace(place), SAVE_PLACE_MS);
  }

  // A hidden pane has no sizes, and would always seem to be at the end.
  function rememberPlace() {
    if (element.clientHeight) keepPlace(placeNow());
  }

  element.addEventListener('scroll', rememberPlace);
  // What was just unfolded stays in view, also at the end.
  element.addEventListener('click', ({ target }) => {
    if (target.closest('summary')) place = topPlace();
  });
  element.addEventListener('toggle', rememberPlace, true);
  // A pane loses its scroll position while its tab is not shown.
  const resized = new ResizeObserver(moveToPlace);
  resized.observe(element);
  const grown = new ResizeObserver(() => { if (!place) moveToPlace(); });
  grown.observe(list);
  grown.observe(liveEntry);

  function onLink(event) {
    const link = event.target.closest('a');
    if (!link) return;
    // The app's own page would go there otherwise.
    event.preventDefault();
    if (event.type === 'click') openLink(link.href);
  }
  element.addEventListener('click', onLink);
  element.addEventListener('auxclick', onLink);

  function drawEntries(entries) {
    const next = entries.map((entry, index) => {
      const before = shown[index];
      if (before?.entry === entry) return before;
      const node = entryNode(entry);
      if (before) before.node.replaceWith(node);
      else list.append(node);
      return { entry, node };
    });
    for (const { node } of shown.slice(entries.length)) node.remove();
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
    end() {
      clearTimeout(saving);
      resized.disconnect();
      grown.disconnect();
    },
  };
}
