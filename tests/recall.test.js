import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createRecall } from '../src/chat/prompt/recall.js';

const typed = (value, caret = value.length) => ({ value, selectionStart: caret, selectionEnd: caret });

test('goes back to earlier messages and returns to the draft', () => {
  const recall = createRecall();
  recall.know(['one', 'two']);

  assert.equal(recall.earlier(typed('draft')), null);
  assert.equal(recall.earlier(typed('draft', 0)), 'two');
  assert.equal(recall.earlier(typed('two')), 'one');
  assert.equal(recall.earlier(typed('one')), null);
  assert.equal(recall.later(typed('one')), 'two');
  assert.equal(recall.later(typed('two')), 'draft');
  assert.equal(recall.later(typed('draft')), null);
});

test('an edited message is left alone', () => {
  const recall = createRecall();
  recall.know(['one']);
  recall.earlier(typed(''));

  assert.equal(recall.earlier(typed('one more')), null);
  assert.equal(recall.later(typed('one more')), null);
});
