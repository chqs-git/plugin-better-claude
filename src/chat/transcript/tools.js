import { el } from '../../lib/dom.js';
import { lineDiff } from './lineDiff.js';
import { markdown } from './markdown.js';

const PREVIEW_LINES = 4;
const SHOWN_DIFF_LINES = 40;
const SIGNS = { ' ': 'same', '-': 'removed', '+': 'added' };
const TODO_MARKS = { completed: '☒', in_progress: '◼', pending: '☐' };
// Their body already says what the result would.
const HIDES_RESULT = new Set(['Edit', 'Write', 'TodoWrite']);

const code = (text) => el('pre', {}, el('code', { textContent: text }));

function folded(text) {
  const lines = text.split('\n');
  if (lines.length <= PREVIEW_LINES) return code(text);
  return el('details', { className: 'folded' },
    el('summary', {},
      el('pre', { textContent: lines.slice(0, PREVIEW_LINES).join('\n') }),
      el('span', { className: 'more', textContent: `${lines.length - PREVIEW_LINES} more lines` })),
    code(lines.slice(PREVIEW_LINES).join('\n')));
}

function diff(before = '', after = '') {
  const lines = lineDiff(before, after);
  const count = (wanted) => lines.filter(({ sign }) => sign === wanted).length;
  return el('details', { className: 'diff', open: lines.length <= SHOWN_DIFF_LINES },
    el('summary', { textContent: `${count('+')} added, ${count('-')} removed` }),
    el('pre', {}, ...lines.map(({ sign, text }) => el('div', { className: SIGNS[sign], textContent: `${sign} ${text}` }))));
}

const todos = (items) => el('ul', { className: 'todos' }, ...items.map(({ status, content }) => (
  el('li', { className: status, textContent: `${TODO_MARKS[status] ?? '☐'} ${content}` }))));

const bodies = {
  Edit: (input) => diff(input.old_string, input.new_string),
  Write: ({ content }) => diff('', content),
  Bash: ({ command }) => folded(command ?? ''),
  ExitPlanMode: ({ plan }) => markdown(plan ?? ''),
  TodoWrite: ({ todos: items }) => todos(items ?? []),
};

// Claude can get the types of its input wrong, and an error here would turn the whole plugin off.
function bodyOf(name, input) {
  try {
    return bodies[name](input);
  } catch {
    return folded(JSON.stringify(input, null, 2));
  }
}

function aboutOf(name, input) {
  if (name === 'Bash') return input.description ?? '';
  if (Object.hasOwn(bodies, name)) return input.file_path ?? '';
  const known = input.file_path ?? input.pattern ?? input.url ?? input.query ?? input.description ?? input.skill;
  return known ?? (Object.keys(input).length ? JSON.stringify(input) : '');
}

export function toolCard({ name, input, state, result }) {
  const about = String(aboutOf(name, input));
  const showsResult = result && (state === 'failed' || !HIDES_RESULT.has(name));
  return el('div', { className: `tool ${state}` },
    el('div', { className: 'head' },
      el('span', { className: 'state', role: 'img', ariaLabel: state }),
      el('strong', { textContent: name }),
      el('span', { className: 'about', textContent: about, title: about })),
    Object.hasOwn(bodies, name) && bodyOf(name, input),
    showsResult && el('div', { className: 'result' }, folded(result)));
}
