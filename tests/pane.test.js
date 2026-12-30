import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createConversation } from '../src/chat/conversation.js';
import { argumentsFor } from '../src/chat/pane.js';

test('the helper starts with the session and the settings that were chosen', () => {
  const chat = { id: 'p1', panes: [] };
  assert.deepEqual(argumentsFor(chat, { folder: '/work' }), ['--pane', 'p1']);
  assert.deepEqual(argumentsFor(chat, { session: 'a-1', mode: 'plan', effort: 'high', place: null }), ['--pane', 'p1', '--resume', 'a-1', '--effort', 'high', '--permission-mode', 'plan']);
});

test('the helper hears again which panes the chat opened', () => {
  const conversation = createConversation();
  conversation.take({ type: 'pane', id: 'p2', label: 'form.html', is_page: true, submissions: 0 });
  conversation.take({ type: 'pane', id: 'p2', label: 'form.html', is_page: true, submissions: 1 });

  const [, , name, panes] = argumentsFor({ id: 'p1', panes: conversation.panes }, {});
  assert.equal(name, '--panes');
  assert.deepEqual(JSON.parse(panes), [{ id: 'p2', label: 'form.html', is_page: true, submissions: 1 }]);
});
