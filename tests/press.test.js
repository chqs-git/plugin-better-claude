import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createPressGate } from '../src/chat/blocks/frame/press.js';

test('a press lets one message through', (context) => {
  context.mock.timers.enable({ apis: ['setInterval'] });
  let isPressed = false;
  let refusals = 0;
  const maySend = createPressGate({ isPressed: () => isPressed, whenRefused: () => { refusals += 1; } });
  assert.equal(maySend(), false);
  assert.equal(refusals, 0);

  isPressed = true;
  assert.deepEqual([maySend(), maySend(), maySend()], [true, false, false]);
  assert.equal(refusals, 1);
  isPressed = false;
  context.mock.timers.tick(250);
  isPressed = true;
  assert.equal(maySend(), true);
});
