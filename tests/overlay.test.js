import assert from 'node:assert/strict';
import { test } from 'node:test';

import { blockToOpen } from '../src/chat/blocks/overlay.js';

const VIEW = { top: 0, bottom: 100 };

const block = ({ top, bottom, holds = null, isVisible = true }) => ({
  contains: (node) => node !== null && node === holds,
  checkVisibility: () => isVisible,
  getBoundingClientRect: () => ({ top, bottom }),
});

test('the shortcut opens the block that has the keyboard, or else the last one in view', () => {
  const above = block({ top: -50, bottom: -10, holds: 'frame' });
  const first = block({ top: -10, bottom: 40 });
  const last = block({ top: 90, bottom: 300 });
  const folded = block({ top: 95, bottom: 95, isVisible: false });
  const below = block({ top: 120, bottom: 200 });
  const blocks = [above, first, last, folded, below];

  assert.equal(blockToOpen(blocks, 'frame', VIEW), above);
  assert.equal(blockToOpen(blocks, 'prompt', VIEW), last);
  assert.equal(blockToOpen([above, below], 'prompt', VIEW), undefined);
});
