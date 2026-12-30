import assert from 'node:assert/strict';
import { test } from 'node:test';

import { lineDiff } from '../src/chat/transcript/lineDiff.js';

const diff = (before, after) => lineDiff(before, after).map(({ sign, text }) => sign + text);

test('lines that stayed between two changes are not marked', () => {
  assert.deepEqual(diff('a\nb\nc\nd\ne', 'a\nB\nc\nD\ne'), [' a', '-b', '+B', ' c', '-d', '+D', ' e']);
});

test('a text that is new, gone, the same or longer', () => {
  assert.deepEqual(diff('', 'a\nb'), ['+a', '+b']);
  assert.deepEqual(diff('a', ''), ['-a']);
  assert.deepEqual(diff('a\na', 'a\na'), [' a', ' a']);
  assert.deepEqual(diff('a\na', 'a\na\na'), [' a', ' a', '+a']);
});

test('the end of the last line is no line, unless it is what changed', () => {
  assert.deepEqual(diff('', 'a\nb\n'), ['+a', '+b']);
  assert.deepEqual(diff('a\n', 'b\n'), ['-a', '+b']);
  assert.deepEqual(diff('a', 'a\n'), [' a', '+']);
});

test('a huge change still gives every line', () => {
  const lines = (name) => Array.from({ length: 3000 }, (_, index) => `${name}${index}`).join('\n');
  assert.equal(lineDiff(lines('a'), lines('b')).length, 6000);
});
