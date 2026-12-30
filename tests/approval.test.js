import assert from 'node:assert/strict';
import { test } from 'node:test';

import { choicesOf } from '../src/chat/approval/answers.js';
import { createQuestions } from '../src/chat/approval/questions.js';

const rule = { type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'touch a' }], behavior: 'allow', destination: 'localSettings' };
const folder = { type: 'addDirectories', directories: ['/work'], destination: 'session' };
const mode = { type: 'setMode', mode: 'acceptEdits', destination: 'session' };
const input = { command: 'touch a' };

test('a choice says and grants only what Claude suggested', () => {
  const choices = choicesOf({ tool: 'Bash', input, suggestions: [rule, folder, mode, { ...rule, behavior: 'deny' }, { type: 'new' }] });

  assert.deepEqual(choices.map(({ label }) => label), [
    'Yes',
    'Yes, and don’t ask again for Bash(touch a) in this project',
    'Yes, and allow all of /work in this session, and switch to “Accept edits”',
    'No',
  ]);
  assert.deepEqual(choices[0].answer, { behavior: 'allow', updatedInput: input });
  assert.deepEqual(choices[1].answer.updatedPermissions, [rule]);
  assert.deepEqual(choices[2].answer.updatedPermissions, [folder, mode]);
  assert.equal(choices[3].reply('use b').behavior, 'deny');
  assert.match(choices[3].reply('use b').message, /use b$/);
});

test('an approved plan always names the mode it goes on in', () => {
  const modes = (offersAuto) => choicesOf({ tool: 'ExitPlanMode', input: {}, offersAuto })
    .flatMap(({ answer }) => answer?.updatedPermissions ?? []).map((grant) => grant.mode);

  assert.deepEqual(modes(false), ['acceptEdits', 'default']);
  assert.deepEqual(modes(true), ['acceptEdits', 'auto', 'default']);
});

test('questions are answered one by one, with one choice, more, or something else', () => {
  const options = [{ label: 'Red' }, { label: 'Blue' }, { label: 'Green' }];
  const asked = { questions: [{ question: 'One?', options }, { question: 'More?', options, multiSelect: true }] };
  let response;
  const questions = createQuestions(asked, { draw() {}, answer: (given) => { response = given; } });
  const pick = (index) => questions.choices()[index].run();

  pick(0);
  questions.back();
  pick(1);
  assert.equal(questions.text(), 'More?');
  assert.equal(questions.choices().length, 4);
  pick(0);
  pick(1);
  pick(2);
  pick(1);
  questions.choices()[3].reply('Pink');
  assert.equal(response, undefined);
  assert.equal(questions.choices()[4].label, 'Send');
  pick(4);

  assert.deepEqual(response, { behavior: 'allow', updatedInput: { ...asked, answers: { 'One?': 'Blue', 'More?': 'Red, Green, Pink' } } });
});
