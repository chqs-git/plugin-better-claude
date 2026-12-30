import assert from 'node:assert/strict';
import { test } from 'node:test';

import { argumentsFor } from '../src/chat/pane.js';

test('the helper starts with the session and the settings that were chosen', () => {
  assert.deepEqual(argumentsFor({ folder: '/work' }), []);
  assert.deepEqual(argumentsFor({ session: 'a-1', mode: 'plan', effort: 'high', place: null }), ['--resume', 'a-1', '--effort', 'high', '--permission-mode', 'plan']);
});
