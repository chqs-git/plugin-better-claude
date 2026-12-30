import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readMarkdown } from '../src/chat/transcript/details.js';

const grouped = (text) => readMarkdown(text).filter(({ type }) => type !== 'space');
const typesOf = (tokens) => tokens.map(({ type }) => type);

test('what is folded away becomes one token, with its markdown inside', () => {
  const [before, details, after] = grouped('Before\n\n<details>\n<summary>Click <b>me</b></summary>\n\nHidden **text**.\n\n```html\n</details>\n```\n\n</details>\n\nAfter');
  assert.deepEqual(typesOf([before, details, after]), ['paragraph', 'details', 'paragraph']);
  assert.equal(details.summary, 'Click me');
  assert.equal(details.isOpen, false);
  assert.deepEqual(typesOf(details.tokens).filter((type) => type !== 'space'), ['paragraph', 'code']);
});

test('one in another, on one line, or without an end', () => {
  const [outer, last] = grouped('<details open><summary>Out</summary>\n\n<details><summary>In</summary>x</details>\n\ny\n\n</details>\n\n- z');
  assert.equal(outer.isOpen, true);
  assert.equal(last.type, 'list');
  const [inner] = outer.tokens.filter(({ type }) => type === 'details');
  assert.equal(inner.summary, 'In');
  assert.equal(inner.tokens[0].raw, 'x');

  const [open, ...rest] = grouped('<details>\n<summary>Still</summary>\n\nbeing written');
  assert.equal(open.tokens.find(({ type }) => type === 'paragraph').raw, 'being written');
  assert.deepEqual(rest, []);
  assert.equal(grouped('<details>')[0].summary, 'Details');
});

test('the end counts wherever it stands, but not in code', () => {
  for (const inside of ['foo</details>', '- a\n\n  </details>', '> q\n</details>', 'the `</details>` tag\n\n</details>', '```\n</details>\n```\n</details>', '- a\n  ```\n  </details>\n  ```\n\n</details>']) {
    const tokens = grouped(`<details><summary>x</summary>\n\n${inside}\n\n## After`);
    assert.deepEqual(typesOf(tokens), ['details', 'heading'], inside);
  }
});

test('links find their address outside, also in a list', () => {
  const inList = grouped('- x\n\n  <details><summary>s</summary>\n\n  see [a][1]\n\n  </details>\n\n[1]: https://a.b')[0].items[0].tokens;
  const [paragraph] = inList.find(({ type }) => type === 'details').tokens.filter(({ type }) => type === 'paragraph');
  assert.equal(paragraph.tokens[1].href, 'https://a.b');
});
