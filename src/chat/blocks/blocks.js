import { boardBlock } from './board/board.js';
import { createCard, problemNote } from './card.js';
import { codeBlock } from './code.js';
import { createFiles } from './files.js';
import { frameOpener } from './frame/opener.js';
import { imageBlock } from './image.js';
import { mermaidBlock } from './mermaid.js';
import { renderBlock } from './render/render.js';

const builders = { mermaid: mermaidBlock, board: boardBlock, render: renderBlock };

// The name of a file can have a percent sign that encodes nothing.
function pathOf(href) {
  try {
    return decodeURIComponent(href);
  } catch {
    return href;
  }
}

// The blocks of finished replies. They follow files and hold frames, so each must be ended.
export function createBlocks({ openFrame, askFile, dropFile, send, openLink, tell, toggleOpen }) {
  const files = createFiles({ ask: askFile, drop: dropFile });
  const tools = { files, openFrame: frameOpener({ open: openFrame, send, openLink, tell, toggleOpen }) };
  const shown = new Set();

  // `text` is what its copy button copies.
  function show(text, block) {
    const card = createCard({ label: block.label, text, body: block.body });
    shown.add({ ...block, card });
    return card.element;
  }

  function attempt(label, build) {
    try {
      return build();
    } catch (error) {
      return { label, body: problemNote(error.message) };
    }
  }

  function end(block) {
    shown.delete(block);
    block.end?.();
    block.card.end();
  }

  return {
    fenced({ lang, text }) {
      const language = /^\S*/.exec(lang ?? '')[0].toLowerCase();
      const build = Object.hasOwn(builders, language) ? builders[language] : codeBlock;
      return show(text, attempt(language, () => build({ language, text }, tools)));
    },
    table: (table, text) => show(text, { label: 'table', body: table }),
    image: ({ href, text: alt }) => show(href, attempt(alt, () => imageBlock({ file: pathOf(href), alt }, tools))),
    takeFile: files.take,
    askFilesAgain: files.askAgain,
    restyle: () => shown.forEach(({ restyle }) => restyle?.()),
    endIn: (node) => [...shown].filter(({ card }) => node.contains(card.element)).forEach(end),
    endAll() {
      files.end();
      [...shown].forEach(end);
    },
  };
}
