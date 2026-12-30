import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { createConversation } from '../src/chat/conversation.js';

// As the helper passes it on: what the page sent is in there too.
function recorded(name) {
  const text = readFileSync(new URL(`../helper/tests/recordings/${name}.txt`, import.meta.url), 'utf8');
  return text.trim().split('\n').map((line) => (
    line.startsWith('> ') ? { type: 'page_input', message: JSON.parse(line.slice(2)) } : JSON.parse(line)));
}

function play(messages) {
  const conversation = createConversation();
  messages.forEach(conversation.take);
  return conversation;
}

test('a recorded session gives the question and the reply', () => {
  const { entries, live, session } = play(recorded('resume'));

  assert.deepEqual(entries, [
    { from: 'user', text: 'Which file did you create? Reply with its name only.' },
    { from: 'claude', text: 'note.txt' },
  ]);
  assert.equal(live, '');
  assert.match(session, /^[\da-f-]{36}$/);
});

test('a reply that is still being written is whole at every moment', () => {
  const messages = recorded('resume');
  const reply = messages.findIndex(({ type }) => type === 'assistant');

  assert.equal(play(messages.slice(0, reply)).live, 'note.txt');
});

test('an approval and an interrupt are said', () => {
  const notes = (name) => play(recorded(name)).entries.filter(({ from }) => from === 'note');

  assert.match(notes('approval')[0].text, /approval to use Bash/);
  assert.equal(notes('interrupt').length, 1);
});

test('a session that is gone or cleared is forgotten', () => {
  assert.equal(play([]).session, undefined);
  assert.equal(play(recorded('gone')).session, null);
  assert.equal(play([...recorded('resume'), ...recorded('clear')]).session, null);
});

test('a half-written reply does not outlive its helper', () => {
  const messages = recorded('resume');
  const half = messages.slice(0, messages.findIndex(({ type }) => type === 'assistant'));

  assert.equal(play([...half, { type: 'started' }]).live, '');
  const conversation = play(half);
  conversation.end('ended');
  assert.equal(conversation.live, '');
});
