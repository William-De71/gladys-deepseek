import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReasoningStore, keyOf } from '../src/reasoning.js';

const callMessage = (...ids) => ({
  role: 'assistant',
  content: null,
  tool_calls: ids.map((id) => ({ id, type: 'function', function: { name: 'f', arguments: '{}' } })),
});

test('an answer is known by its tool call ids, else by its text', () => {
  assert.equal(keyOf(callMessage('call_00_a', 'call_01_b')), 'calls:call_00_a,call_01_b');
  assert.equal(keyOf({ content: ' Fait. ' }), keyOf({ content: 'Fait.' }));
  assert.notEqual(keyOf({ content: 'Fait.' }), keyOf({ content: 'Pas fait.' }));
  assert.equal(keyOf({ content: '' }), null);
  assert.equal(keyOf(null), null);
});

test('remember and recall, empty reasoning kept, unknown answers undefined', () => {
  const store = createReasoningStore();
  store.remember(callMessage('call_00_a'), 'je réfléchis');
  store.remember({ content: 'Fait.' }, undefined);
  assert.equal(store.recall(callMessage('call_00_a')), 'je réfléchis');
  assert.equal(store.recall({ role: 'assistant', content: 'Fait.' }), '');
  assert.equal(store.recall({ content: 'Autre' }), undefined);
  assert.equal(store.size(), 2);
  store.clear();
  assert.equal(store.recall(callMessage('call_00_a')), undefined);
});

test('bounded in age and in number', () => {
  let now = 0;
  const store = createReasoningStore({ now: () => now });
  store.remember({ content: 'old' }, 'x');
  now += 24 * 3600_000 + 1;
  assert.equal(store.recall({ content: 'old' }), undefined, 'too old');
  for (let i = 0; i < 1100; i += 1) {
    store.remember({ content: `answer ${i}` }, 'r');
  }
  assert.equal(store.size(), 1000);
  assert.equal(store.recall({ content: 'answer 0' }), undefined, 'the oldest go first');
  assert.equal(store.recall({ content: 'answer 1099' }), 'r');
});
