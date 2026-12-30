import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { createConversation } from '../src/chat/conversation.js';

// As the helper passes it on: what the page sent is in there too, but not what the helper asked for itself.
function recorded(name) {
  const text = readFileSync(new URL(`../helper/tests/recordings/${name}.txt`, import.meta.url), 'utf8');
  return text.trim().split('\n').filter((line) => !line.includes('"request_id":"setup-') || !line.startsWith('> ')).map((line) => (
    line.startsWith('> ') ? { type: 'page_input', message: JSON.parse(line.slice(2)) } : JSON.parse(line)));
}

function play(messages) {
  const conversation = createConversation();
  messages.forEach(conversation.take);
  return conversation;
}

const typesOf = ({ entries }) => entries.map(({ type }) => type);
const says = (content, type = 'user') => ({ type, message: { role: type, content } });
const asks = (request) => ({ type: 'page_input', message: { type: 'control_request', request_id: request.subtype, request } });
const answers = (id, subtype = 'success') => ({ type: 'control_response', response: { subtype, request_id: id, error: 'refused' } });
const picks = (request) => [asks(request), answers(request.subtype)];

test('a recorded session gives the question and the reply', () => {
  const { entries, live, session, sent } = play(recorded('resume'));

  assert.deepEqual(entries, [
    { id: 1, type: 'user', text: 'Which file did you create? Reply with its name only.', images: [] },
    { id: 2, type: 'text', text: 'note.txt' },
  ]);
  assert.equal(live, '');
  assert.deepEqual(sent, [entries[0].text]);
  assert.match(session, /^[\da-f-]{36}$/);
});

test('a reply that is still being written is whole at every moment', () => {
  const messages = recorded('resume');
  const reply = messages.findIndex(({ type }) => type === 'assistant');

  assert.equal(play(messages.slice(0, reply)).live, 'note.txt');
});

test('a tool call gets its result, and only its entry changes', () => {
  const messages = recorded('approval');
  const result = messages.findIndex(({ type }) => type === 'user');
  const conversation = play(messages.slice(0, result));
  const [question, before] = conversation.entries;
  assert.equal(before.state, 'running');

  conversation.take(messages[result]);
  const [sameQuestion, after] = conversation.entries;
  assert.equal(sameQuestion, question);
  assert.notEqual(after, before);
  assert.deepEqual(after, {
    id: before.id, type: 'tool', toolId: before.toolId, name: 'Bash', state: 'done',
    input: { command: 'touch note.txt', description: 'Create empty note.txt file' },
    result: '(Bash completed with no output)',
  });
});

test('an interrupt is said', () => {
  assert.equal(play(recorded('interrupt')).entries.filter(({ type }) => type === 'note').length, 1);
});

test('an approval is open until it is answered in any window, withdrawn, or Claude has ended', () => {
  const messages = recorded('approval');
  const asked = messages.findIndex(({ type }) => type === 'control_request');
  const open = () => play(messages.slice(0, asked + 1));

  const [approval] = open().approvals;
  assert.equal(approval.tool, 'Bash');
  assert.equal(approval.suggestions.length, 3);
  const endings = [messages[asked + 1], { type: 'control_cancel_request', request_id: approval.id }, { type: 'exited' }];
  for (const ending of endings) {
    const conversation = open();
    conversation.take(ending);
    assert.deepEqual(conversation.approvals, []);
  }
});

test('a session that is gone or cleared is forgotten', () => {
  assert.equal(play([]).session, undefined);
  assert.equal(play(recorded('gone')).session, null);
  const cleared = play([...recorded('resume'), ...recorded('clear')]);
  assert.equal(cleared.session, null);
  assert.deepEqual(cleared.entries, []);
  assert.equal(cleared.sent.length, 2);
});

test('nothing half-done outlives its helper', () => {
  const messages = recorded('resume');
  const half = messages.slice(0, messages.findIndex(({ type }) => type === 'assistant'));
  assert.equal(play([...half, { type: 'started' }]).live, '');

  const conversation = play([...half, says([{ type: 'tool_use', id: 'a', name: 'Bash' }], 'assistant'), { type: 'status', state: 'working' }]);
  conversation.end('ended');
  assert.equal(conversation.activity, null);
  assert.equal(conversation.entries.find(({ type }) => type === 'tool').state, 'failed');
});

test('a resumed session replaces what was shown', () => {
  const conversation = play([...recorded('resume'), {
    type: 'history',
    id: 'old',
    entries: [
      says('<command-name>/review</command-name><command-args>now</command-args>'),
      says('<task-notification>x</task-notification>'),
      says('<div> is off'),
      says('<local-command-stdout>Done</local-command-stdout>'),
      says([{ type: 'thinking', thinking: 'hm' }, { type: 'tool_use', id: 'a', name: 'Read' }], 'assistant'),
      says([{ type: 'tool_result', tool_use_id: 'a', content: [{ type: 'text', text: 'x' }] }]),
    ],
  }]);

  assert.deepEqual(typesOf(conversation), ['user', 'user', 'note', 'thinking', 'tool']);
  assert.equal(conversation.entries[0].text, '/review now');
  assert.equal(conversation.entries[1].text, '<div> is off');
  assert.equal(conversation.entries[4].result, 'x');
  assert.equal(conversation.session, 'old');
});

test('an entry has the same id after a restart, whatever this page said itself', () => {
  const [first, ...rest] = recorded('resume');
  const live = play([first]);
  live.note('only here');
  rest.forEach(live.take);

  const ids = ({ entries }) => entries.map(({ id }) => id).filter(Boolean);
  assert.deepEqual(ids(live), ids(play([first, ...rest])));
});

test('the settings are the ones that apply, and those the user chose are kept', () => {
  const { settings, models, commands, picked } = play(recorded('approval'));
  assert.deepEqual(settings, { model: 'claude-haiku-5-5', effort: 'low', mode: 'default' });
  assert.equal(models[0].value, 'haiku');
  assert.equal(commands[0].name, 'compact');
  assert.deepEqual(picked, {});

  const chosen = play([
    ...picks({ subtype: 'set_model', model: 'opus' }),
    ...picks({ subtype: 'apply_flag_settings', settings: { effortLevel: 'high' } }),
    ...picks({ subtype: 'set_permission_mode', mode: 'plan' }),
    { type: 'control_response', response: { response: { current_permission_mode: 'default' } } },
  ]);
  assert.deepEqual(chosen.picked, { model: 'opus', effort: 'high', mode: 'plan' });
  chosen.take({ type: 'system', permissionMode: 'acceptEdits' });
  assert.equal(chosen.picked.mode, 'acceptEdits');
});

test('a setting that Claude refuses is not kept', () => {
  const conversation = play([...picks({ subtype: 'set_permission_mode', mode: 'plan' }), asks({ subtype: 'set_permission_mode', mode: 'auto' })]);
  conversation.take(answers('set_permission_mode', 'error'));
  assert.equal(conversation.picked.mode, 'plan');
  assert.equal(conversation.entries.at(-1).text, 'refused');
});

test('the activity counts from the start of the turn', () => {
  const conversation = play([{ type: 'status', state: 'working', since: 1 }, { type: 'status', state: 'blocked', since: 2 }]);
  assert.deepEqual(conversation.activity, { verb: 'Waiting for you', since: 1, tokens: 0 });
  conversation.take({ type: 'status', state: 'done', since: 3 });
  assert.equal(conversation.activity, null);
});

test('an approval Claude is careful about is marked, and grants nothing lasting', () => {
  const request = { subtype: 'can_use_tool', tool_name: 'Bash', input: {}, permission_suggestions: [{ type: 'addRules' }] };
  const approvalOf = (flags) => play([{ type: 'control_request', request_id: 'a', request: { ...request, ...flags } }]).approvals[0];

  assert.equal(approvalOf({}).needsCare, false);
  assert.equal(approvalOf({}).suggestions.length, 1);
  assert.equal(approvalOf({ default_to_no: true }).needsCare, true);
  assert.deepEqual(approvalOf({ suppress_always_allow_rule: true }).suggestions, []);
});
