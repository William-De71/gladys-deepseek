import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHAT_MODELS,
  DEFAULT_CONFIG,
  MODELS,
  normalizeConfig,
  outputBudget,
  presetName,
  resolveModel,
  ROUTER_MODELS,
  thinkingFor,
} from '../src/config.js';

test('defaults fill an empty or broken configuration', () => {
  assert.deepEqual(normalizeConfig(), DEFAULT_CONFIG);
  assert.deepEqual(normalizeConfig(null), DEFAULT_CONFIG);
  const config = normalizeConfig({
    api_key: '  sk-abc  ',
    model: 'deepseek-chat',
    fast_model: 'custom',
    custom_model: 'bad id with spaces',
    reasoning: 'medium',
    max_tokens: '999999',
    low_balance: '-3',
  });
  assert.equal(config.api_key, 'sk-abc');
  assert.equal(config.model, 'deepseek-flash', 'an unknown model falls back');
  assert.equal(config.fast_model, 'custom');
  assert.equal(config.custom_model, '', 'an id that cannot be a model id is ignored');
  assert.equal(config.reasoning, 'low');
  assert.equal(config.max_tokens, 65536);
  assert.equal(config.low_balance, 0);
  assert.equal(normalizeConfig({ max_tokens: 'x' }).max_tokens, 8192);
  assert.equal(normalizeConfig({ max_tokens: 10 }).max_tokens, 1024);
  assert.equal(normalizeConfig({ low_balance: '2.5' }).low_balance, 2.5);
  assert.equal(normalizeConfig({ low_balance: '' }).low_balance, 1);
  assert.equal(normalizeConfig({ low_balance: 0 }).low_balance, 0);
  assert.equal(normalizeConfig({ low_balance: 5000 }).low_balance, 1000);
});

test('each select keeps only its values, every preset is described with a price', () => {
  assert.equal(normalizeConfig({ model: 'deepseek-v4-pro' }).model, 'deepseek-v4-pro');
  assert.equal(normalizeConfig({ fast_model: 'deepseek-v4-pro' }).fast_model, 'deepseek-v4-pro');
  for (const id of [...CHAT_MODELS, ...ROUTER_MODELS]) {
    assert.ok(MODELS[id], id);
    assert.ok(MODELS[id].price.hit < MODELS[id].price.miss);
  }
});

test('a select set to "custom" calls the custom id, null when it is empty', () => {
  for (const id of ['deepseek-v5-flash', 'deepseek-chat', 'deepseek-v4.2-pro']) {
    const config = normalizeConfig({ model: 'custom', custom_model: ` ${id} ` });
    assert.equal(resolveModel(config, 'model'), id);
    assert.equal(resolveModel(config, 'fast_model'), 'deepseek-flash');
  }
  assert.equal(resolveModel(normalizeConfig({ model: 'custom' }), 'model'), null);
  assert.equal(presetName('deepseek-v4-pro'), 'DeepSeek V4 Pro');
  assert.equal(presetName('x'), 'x');
});

test('the thinking parameters of each level', () => {
  assert.deepEqual(thinkingFor('none'), { thinking: { type: 'disabled' } });
  assert.deepEqual(thinkingFor('low'), { thinking: { type: 'enabled' }, reasoning_effort: 'low' });
  assert.deepEqual(thinkingFor('max'), { thinking: { type: 'enabled' }, reasoning_effort: 'max' });
  assert.deepEqual(thinkingFor('bogus'), { thinking: { type: 'disabled' } });
});

test('the output budget follows the configuration, the caller and the bounds', () => {
  assert.equal(outputBudget('deepseek-flash', 8192), 8192);
  assert.equal(outputBudget('deepseek-flash', 8192, 9000), 9000);
  assert.equal(outputBudget('deepseek-flash', 8192, 999999), 65536);
  assert.equal(outputBudget('x', 2048, 'x'), 2048);
});
