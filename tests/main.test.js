import assert from 'node:assert/strict';
import { test } from 'node:test';

import { activate } from '../src/main.js';

function started(folder) {
  const seen = {};
  activate({
    currentFolder: () => folder,
    panes: { register: (type) => { seen.type = type; }, open: (pane) => { seen.opened = pane; } },
    commands: { register: (command) => { seen.command = command; } },
  });
  return seen;
}

function optionsOfNewChat(folder) {
  const seen = started(folder);
  seen.command.run();
  assert.deepEqual(seen.type.split.options(), seen.opened.options);
  return seen.opened.options;
}

test('a new chat starts in the current folder, and asks when there is none', () => {
  assert.deepEqual(optionsOfNewChat('/work/app'), { folder: '/work/app' });
  assert.deepEqual(optionsOfNewChat(null), {});
});
