import { Lexer } from '../../vendor/marked.esm.js';

const OPENING = /^\s*<details(\s+open)?[^>]*>\s*(?:<summary[^>]*>([\s\S]*?)<\/summary>)?/i;
// Code comes first, so that a tag in it does not count.
const FENCED = /^[ \t>]*(?<fence>`{3,}|~{3,})[\s\S]*?(?:^[ \t>]*\k<fence>[`~]*[ \t]*$|(?![\s\S]))/.source;
const INLINE_CODE = /(?<!`)(?<ticks>`+)(?!`)[\s\S]*?(?<!`)\k<ticks>(?!`)/.source;
const TAG = /<(?<slash>\/?)details\b[^>]*>/.source;
const CODE_OR_TAG = new RegExp(`${FENCED}|${INLINE_CODE}|${TAG}`, 'gim');
const ANY_TAG = /<[^>]*>/g;

// `links` are the addresses that the whole text defines for its `[name][1]` links.
function lex(text, links) {
  const lexer = new Lexer();
  Object.assign(lexer.tokens.links, links);
  return lexer.lex(text);
}

// Where the first one in `text` is closed. One that is still being written goes on to the end.
function closingIn(text) {
  let depth = 0;
  for (const { 0: found, index, groups } of text.matchAll(CODE_OR_TAG)) {
    if (groups.slash === undefined) continue;
    depth += groups.slash ? -1 : 1;
    if (!depth) return { start: index, end: index + found.length };
  }
  return { start: text.length, end: text.length };
}

function groupInside(token, links) {
  if (token.type === 'list') return { ...token, items: token.items.map((item) => ({ ...item, tokens: group(item.tokens, links) })) };
  return token.type === 'blockquote' ? { ...token, tokens: group(token.tokens, links) } : token;
}

// marked splits a `<details>` into its tags and what is between them. This makes it one token.
function group(tokens, links) {
  const at = tokens.findIndex(({ type, raw }) => type === 'html' && OPENING.test(raw));
  const before = (at < 0 ? tokens : tokens.slice(0, at)).map((token) => groupInside(token, links));
  if (at < 0) return before;
  const text = tokens.slice(at).map(({ raw }) => raw).join('');
  const [tags, isOpen, summary = 'Details'] = OPENING.exec(text);
  const { start, end } = closingIn(text);
  return [
    ...before,
    {
      type: 'details',
      raw: text.slice(0, end),
      isOpen: Boolean(isOpen),
      summary: summary.replace(ANY_TAG, '').trim(),
      tokens: group(lex(text.slice(tags.length, start), links), links),
    },
    ...group(lex(text.slice(end), links), links),
  ];
}

export function readMarkdown(text) {
  const tokens = lex(text);
  return group(tokens, tokens.links);
}
