import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG_TTL_MS, createCatalog, summarize } from '../src/catalog.js';
import { MODELS } from './helpers/fake-deepseek.js';

test('a catalog entry keeps the name, the limits and whether the model reads images', () => {
  assert.deepEqual(summarize(MODELS[0]), {
    id: 'deepseek-flash',
    name: 'DeepSeek-V4.1-Flash',
    active: true,
    context: 1048576,
    maxOutput: 393216,
    images: true,
  });
  assert.equal(summarize(MODELS[1]).images, false);
  assert.equal(summarize({ id: 'x', active: false }).active, false);
  assert.equal(summarize({ id: 'x' }).context, null);
  assert.equal(summarize({ id: 'x' }).images, null);
});

test('the catalog is read once, again after 12 hours, and kept on failure', async () => {
  let now = 1_000_000;
  let calls = 0;
  let fail = false;
  const errors = [];
  const catalog = createCatalog({
    fetchModels: async () => {
      calls += 1;
      if (fail) {
        throw new Error('down');
      }
      return [...MODELS, { id: 'deepseek-v5-flash', name: 'DeepSeek-V5-Flash' }];
    },
    now: () => now,
    onError: (err) => errors.push(err.message),
  });
  assert.equal(catalog.loaded(), false);
  assert.equal(catalog.name('deepseek-flash'), 'DeepSeek V4.1 Flash');
  await catalog.ensure();
  await catalog.ensure();
  assert.equal(calls, 1);
  assert.equal(catalog.lookup('deepseek-v4-pro').maxOutput, 393216);
  assert.equal(catalog.lookup('nope'), undefined);
  // A model typed by hand gets the name the API gives.
  assert.equal(catalog.name('deepseek-v5-flash'), 'DeepSeek-V5-Flash');
  now += CATALOG_TTL_MS + 1;
  fail = true;
  await catalog.ensure();
  assert.equal(calls, 2);
  assert.deepEqual(errors, ['down']);
  assert.ok(catalog.lookup('deepseek-flash'), 'the old list stays');
  await catalog.ensure();
  assert.equal(calls, 2, 'no new try within 10 minutes of a failure');
  assert.equal(catalog.name(null), '–');
  assert.equal(catalog.name('deepseek-chat'), 'deepseek-chat');
});

test('a list read by the key check is kept; an empty one is ignored', () => {
  const catalog = createCatalog({ fetchModels: async () => [] });
  catalog.accept([]);
  assert.equal(catalog.loaded(), false);
  catalog.accept(MODELS);
  assert.equal(catalog.loaded(), true);
});
