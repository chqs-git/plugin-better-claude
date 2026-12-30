import { el } from '../../lib/dom.js';
import { createAttachments } from './attachments.js';
import { createChoices } from './choices.js';
import { createRecall } from './recall.js';

const TYPED_COMMAND = /^\/([^\s/]*)$/;
const PLACEHOLDER = 'Message Claude';

// WebKit ends a composition before the Enter that accepts it, which then only has this key code.
const isComposing = (event) => event.isComposing || event.keyCode === 229;
const quoted = (path) => (/\s/.test(path) ? `"${path}"` : path);
const includes = (text, part) => text.toLowerCase().includes(part.toLowerCase());

function contentOf(text, images) {
  if (!images.length) return text;
  return [...images.map(({ source }) => ({ type: 'image', source })), ...(text ? [{ type: 'text', text }] : [])];
}

// `send` gives false when it did not succeed. `ownCommands` are run here and not by Claude.
export function createPrompt({ send, tell, ownCommands }) {
  const field = el('textarea', { rows: 1, ariaLabel: 'Message to Claude', placeholder: PLACEHOLDER });
  const choices = createChoices();
  const attachments = createAttachments({ tell });
  const recall = createRecall();
  let commands = ownCommands;
  let offered = null;

  function fit() {
    field.style.height = 'auto';
    if (field.scrollHeight) field.style.height = `${field.scrollHeight}px`;
  }

  function setText(text, caret = text.length) {
    field.value = text;
    field.setSelectionRange(caret, caret);
    fit();
    suggest();
  }

  function runCommand({ name, run }) {
    if (!run) return setText(`/${name} `);
    setText('');
    return run();
  }

  function matching() {
    if (offered) return offered.filter(({ label }) => includes(label, field.value.trim()));
    const typed = TYPED_COMMAND.exec(field.value)?.[1];
    if (typed === undefined) return [];
    const starts = commands.filter(({ name }) => name.startsWith(typed));
    const contains = commands.filter(({ name }) => !name.startsWith(typed) && includes(name, typed));
    return [...starts, ...contains].map((command) => ({
      label: `/${command.name}`, hint: command.description, run: () => runCommand(command),
    }));
  }

  const suggest = () => choices.show(matching());

  function stopOffering() {
    offered = null;
    field.placeholder = PLACEHOLDER;
    setText('');
  }

  async function submit() {
    const text = field.value.trim();
    const own = ownCommands.find(({ name }) => `/${name}` === text);
    if (own) return runCommand(own);
    if (offered) return undefined;
    setText('');
    const images = await attachments.take();
    if ((!text && !images.length) || await send(contentOf(text, images))) return undefined;
    if (!field.value) setText(text);
    return attachments.putBack(images);
  }

  // Enter sends a command that was typed in full, instead of completing it.
  const isTypedInFull = () => !offered && choices.current().label === field.value;

  function onChoiceKey({ key }) {
    if (key === 'ArrowDown') choices.move(1);
    else if (key === 'ArrowUp') choices.move(-1);
    else if (key === 'Escape' && !offered) choices.show([]);
    else if (key === 'Tab' || (key === 'Enter' && !isTypedInFull())) choices.current().run();
    else return false;
    return true;
  }

  function onRecallKey({ key }) {
    if (key !== 'ArrowUp' && key !== 'ArrowDown') return false;
    const text = key === 'ArrowUp' ? recall.earlier(field) : recall.later(field);
    if (text === null) return false;
    setText(text);
    choices.show([]);
    return true;
  }

  function onKey(event) {
    if (isComposing(event)) return false;
    const isPlain = !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey;
    if (!isPlain) return false;
    if (choices.isOpen() && onChoiceKey(event)) return true;
    if (event.key === 'Escape' && offered) {
      stopOffering();
      return true;
    }
    if (event.key === 'Enter') {
      submit();
      return true;
    }
    return !offered && onRecallKey(event);
  }

  field.addEventListener('keydown', (event) => {
    if (!onKey(event)) return;
    event.preventDefault();
    event.stopPropagation();
  });
  field.addEventListener('input', () => {
    fit();
    suggest();
  });
  field.addEventListener('paste', (event) => {
    const { files, types } = event.clipboardData;
    const pictures = [...files].filter(({ type }) => type.startsWith('image/'));
    // A copied table comes with a picture of itself.
    if (!pictures.length || types.includes('text/plain')) return;
    event.preventDefault();
    pictures.forEach(attachments.add);
  });

  return {
    element: el('div', { className: 'prompt' }, choices.element, attachments.element, field),
    focus: () => field.focus(),
    insertPaths(paths) {
      const before = field.value.slice(0, field.selectionStart);
      const gap = before && !/\s$/.test(before) ? ' ' : '';
      field.setRangeText(`${gap}${paths.map(quoted).join(' ')} `, field.selectionStart, field.selectionEnd, 'end');
      fit();
      suggest();
    },
    // Asks to choose one, and what is typed narrows them down.
    offer(next, placeholder) {
      offered = next.map((choice) => ({
        ...choice,
        run() {
          stopOffering();
          choice.run();
        },
      }));
      field.placeholder = placeholder;
      setText('');
    },
    draw({ commands: theirs, sent }) {
      const own = new Set(ownCommands.map(({ name }) => name));
      commands = [...ownCommands, ...theirs.filter(({ name }) => !own.has(name))];
      recall.know(sent);
    },
  };
}
