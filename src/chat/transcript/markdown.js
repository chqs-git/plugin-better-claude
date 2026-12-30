import { el } from '../../lib/dom.js';
import { isWebAddress } from '../../lib/address.js';
import { readMarkdown } from './details.js';

// Built from marked's tokens and not its HTML: a reply must not add elements of its own to the app's page.
const ENTITY = /&(?:#\w+|\w+);/g;
const HAS_SCHEME = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;

const decode = (text) => text.replace(ENTITY, (entity) => new DOMParser().parseFromString(entity, 'text/html').documentElement.textContent);

const imageLink = ({ href, text }) => link({ href, tokens: [{ type: 'text', text: text || href }] });

// While a reply is being written, its blocks are plain.
const PLAIN = {
  fenced: ({ text }) => el('pre', {}, el('code', { textContent: text })),
  table: (node) => el('div', { className: 'table' }, node),
  image: imageLink,
};

const wrap = (tag) => ({ tokens }, blocks) => el(tag, {}, ...build(tokens, blocks));
const literal = ({ raw }) => raw;

function link({ href: encoded, tokens }) {
  const href = decode(encoded);
  return isWebAddress(href) ? el('a', { href, title: href }, ...build(tokens)) : el('span', {}, ...build(tokens));
}

function cell(tag) {
  return ({ tokens, align }, blocks) => {
    const node = el(tag, {}, ...build(tokens, blocks));
    if (align) node.style.textAlign = align;
    return node;
  };
}

const plainText = ({ tokens }) => el('span', {}, ...build(tokens)).textContent.trim();

function table({ header, rows }, blocks) {
  const row = (tag, cells) => el('tr', {}, ...cells.map((one) => cell(tag)(one, blocks)));
  // With tabs, which spreadsheets paste into cells.
  const text = [header, ...rows].map((cells) => cells.map(plainText).join('\t')).join('\n');
  return blocks.table(el('table', {},
    el('thead', {}, row('th', header)),
    el('tbody', {}, ...rows.map((cells) => row('td', cells)))), text);
}

function list({ ordered, start, items }, blocks) {
  const node = el(ordered ? 'ol' : 'ul', {}, ...items.map(({ task, tokens }) => (
    el('li', { className: task ? 'task' : '' }, ...build(tokens, blocks)))));
  if (ordered) node.start = start;
  return node;
}

const builders = {
  space: () => null,
  def: () => null,
  heading: ({ depth, tokens }, blocks) => el(`h${depth}`, {}, ...build(tokens, blocks)),
  paragraph: wrap('p'),
  blockquote: wrap('blockquote'),
  strong: wrap('strong'),
  em: wrap('em'),
  del: wrap('del'),
  hr: () => el('hr'),
  br: () => el('br'),
  code: (token, blocks) => blocks.fenced(token),
  codespan: ({ text }) => el('code', { textContent: text }),
  checkbox: ({ checked }) => el('input', { type: 'checkbox', checked, disabled: true }),
  image: (token, blocks) => (HAS_SCHEME.test(token.href) ? imageLink(token) : blocks.image(token)),
  details: ({ summary, isOpen, tokens }, blocks) => (
    el('details', { open: isOpen }, el('summary', { textContent: decode(summary) }), ...build(tokens, blocks))),
  text: ({ text, tokens }, blocks) => (tokens ? el('span', {}, ...build(tokens, blocks)) : decode(text)),
  escape: ({ text }) => text,
  link,
  list,
  table,
};

const buildOne = (token, blocks) => (builders[token.type] ?? literal)(token, blocks);
const build = (tokens, blocks = PLAIN) => tokens.map((token) => buildOne(token, blocks));

// Only the blocks that changed are built again, so a long reply stays cheap while it is written.
export function createMarkdown(blocks = PLAIN) {
  const element = el('div', { className: 'markdown' });
  let shown = [];

  function update(text) {
    const tokens = readMarkdown(text).filter(({ type }) => type !== 'space' && type !== 'def');
    const same = tokens.findIndex(({ raw }, index) => raw !== shown[index]?.raw);
    const kept = same < 0 ? tokens.length : same;
    for (const { node } of shown.slice(kept)) node.remove();
    const added = tokens.slice(kept).map((token) => ({ raw: token.raw, node: el('div', { className: 'block' }, buildOne(token, blocks)) }));
    element.append(...added.map(({ node }) => node));
    shown = [...shown.slice(0, kept), ...added];
  }
  return { element, update };
}

export function markdown(text, blocks) {
  const { element, update } = createMarkdown(blocks);
  update(text);
  return element;
}
