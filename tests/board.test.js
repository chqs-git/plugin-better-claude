import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { boardPage } from '../src/chat/blocks/board/page.js';
import { cropOf, readSpec } from '../src/chat/blocks/board/spec.js';
import { createFiles } from '../src/chat/blocks/files.js';

test('a board block names a file, and a part of it', () => {
  assert.deepEqual(readSpec('file: ~/extboard/a b.canvas \ngroup: Flow: one\nnonsense'), { file: '~/extboard/a b.canvas', group: 'Flow: one', nodes: undefined });
  assert.deepEqual(readSpec('file: x.canvas\nnodes: a, b').nodes, ['a', 'b']);
  assert.throws(() => readSpec('group: Flow'), /file:/);

  const canvas = { nodes: [{ id: 'g1', type: 'group', label: 'Flow' }] };
  assert.deepEqual(cropOf(canvas, { group: 'Flow' }), { group: 'g1' });
  assert.throws(() => cropOf(canvas, { group: 'Gone', file: 'x.canvas' }), /no group “Gone” in x.canvas/);
  assert.deepEqual(cropOf(canvas, {}), {});
});

test('a file is asked for once, and drawn again only when it changed', () => {
  const asked = [];
  const dropped = [];
  const drawn = [];
  const files = createFiles({ ask: (file) => asked.push(file), drop: (file) => dropped.push(file) });
  const stop = files.watch('a', (board) => drawn.push(board));
  const stopOther = files.watch('a', () => {});
  assert.deepEqual(asked, ['a']);

  files.take({ file: 'a', text: 'one', images: { x: 'eA==' } });
  files.take({ file: 'a', text: 'one', images: {} });
  files.take({ file: 'a', text: 'two', images: { y: 'eQ==' } });
  assert.deepEqual(drawn.map(({ text }) => text), ['one', 'two']);
  assert.deepEqual(drawn[1].images, { x: 'eA==', y: 'eQ==' });

  // Only an image of the board changed.
  files.take({ file: 'a', images: { x: 'eg==' } });
  assert.equal(drawn.pop().text, 'two');

  files.askAgain();
  assert.deepEqual(asked, ['a', 'a']);
  stop();
  assert.deepEqual(dropped, []);
  stopOther();
  assert.deepEqual(dropped, ['a']);
  files.askAgain();
  files.take({ file: 'a', text: 'three', images: {} });
  assert.equal(asked.length, 2);
  assert.equal(drawn.length, 2);
  files.watch('a', (board) => drawn.push(board));
  assert.equal(drawn[2].text, 'three');
});

test('a page of a board has its images and diagrams in it', async () => {
  createRequire(import.meta.url)('../src/vendor/mermaid.min.js');
  globalThis.window = globalThis;
  const node = (fields) => ({ x: 0, y: 0, width: 200, height: 100, ...fields });
  const text = JSON.stringify({ nodes: [
    node({ id: 'a', type: 'text', text: '```mermaid\nflowchart LR\n  A["<b>x</b> & $& y"] --> B\n```' }),
    node({ id: 'b', type: 'text', text: '```mermaid\nnonsense\n```' }),
    node({ id: 'c', type: 'file', file: 'x.png' }),
  ] });
  const html = await boardPage({ text, images: { 'x.png': 'eA==' } }, { file: 'x.canvas' });
  assert.match(html, /<svg[^>]*mermaid-flowchart/);
  assert.match(html, /<pre class="diagram"[^>]*>nonsense/);
  assert.match(html, /data:image\/png;base64,eA==/);
});
