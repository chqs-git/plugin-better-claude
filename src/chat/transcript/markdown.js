import { el } from '../../lib/dom.js';
import { lexer } from '../../vendor/marked.esm.js';

// Built from marked's tokens and not its HTML: a reply must not add elements of its own to the app's page.
const ENTITY = /&(?:#\w+|\w+);/g;
const WEB_ADDRESS = /^https?:\/\//i;

const decode = (text) => text.replace(ENTITY, (entity) => new DOMParser().parseFromString(entity, 'text/html').documentElement.textContent);

const wrap = (tag) => ({ tokens }) => el(tag, {}, ...build(tokens));
const literal = ({ raw }) => raw;

function link({ href: encoded, tokens }) {
  const href = decode(encoded);
  return WEB_ADDRESS.test(href) ? el('a', { href, title: href }, ...build(tokens)) : el('span', {}, ...build(tokens));
}

function cell(tag) {
  return ({ tokens, align }) => {
    const node = el(tag, {}, ...build(tokens));
    if (align) node.style.textAlign = align;
    return node;
  };
}

function table({ header, rows }) {
  return el('div', { className: 'table' }, el('table', {},
    el('thead', {}, el('tr', {}, ...header.map(cell('th')))),
    el('tbody', {}, ...rows.map((row) => el('tr', {}, ...row.map(cell('td')))))));
}

function list({ ordered, start, items }) {
  const node = el(ordered ? 'ol' : 'ul', {}, ...items.map(({ task, tokens }) => (
    el('li', { className: task ? 'task' : '' }, ...build(tokens)))));
  if (ordered) node.start = start;
  return node;
}

const builders = {
  space: () => null,
  def: () => null,
  heading: ({ depth, tokens }) => el(`h${depth}`, {}, ...build(tokens)),
  paragraph: wrap('p'),
  blockquote: wrap('blockquote'),
  strong: wrap('strong'),
  em: wrap('em'),
  del: wrap('del'),
  hr: () => el('hr'),
  br: () => el('br'),
  code: ({ text }) => el('pre', {}, el('code', { textContent: text })),
  codespan: ({ text }) => el('code', { textContent: text }),
  checkbox: ({ checked }) => el('input', { type: 'checkbox', checked, disabled: true }),
  image: ({ href, text }) => link({ href, tokens: [{ type: 'text', text: text || href }] }),
  text: ({ text, tokens }) => (tokens ? el('span', {}, ...build(tokens)) : decode(text)),
  escape: ({ text }) => text,
  link,
  list,
  table,
};

const buildOne = (token) => (builders[token.type] ?? literal)(token);
const build = (tokens) => tokens.map(buildOne);

// Only the blocks that changed are built again, so a long reply stays cheap while it is written.
export function createMarkdown() {
  const element = el('div', { className: 'markdown' });
  let shown = [];

  function update(text) {
    const tokens = lexer(text).filter(({ type }) => type !== 'space' && type !== 'def');
    const same = tokens.findIndex(({ raw }, index) => raw !== shown[index]?.raw);
    const kept = same < 0 ? tokens.length : same;
    for (const { node } of shown.slice(kept)) node.remove();
    const added = tokens.slice(kept).map((token) => ({ raw: token.raw, node: el('div', { className: 'block' }, buildOne(token)) }));
    element.append(...added.map(({ node }) => node));
    shown = [...shown.slice(0, kept), ...added];
  }
  return { element, update };
}

export function markdown(text) {
  const { element, update } = createMarkdown();
  update(text);
  return element;
}
