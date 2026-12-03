// The whole integration against the fake Gladys of the SDK
// (`@gladysassistant/integration-sdk/testing`) and a fake DeepSeek API
// (test/helpers/fake-deepseek.js), a real HTTP server on 127.0.0.1. No test
// touches the network.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate as tick } from 'node:timers/promises';
import {
  AI_CHAT_PURPOSES,
  validateAiCompletion,
  validateWidgetContent,
} from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { ACTIONS, createApp, SCENE_ACTIONS } from '../src/app.js';
import { TRIGGERS } from '../src/events.js';
import { LOW_BALANCE_TRIGGER } from '../src/balance.js';
import { WIDGETS } from '../src/widgets.js';
import { API_KEY, startFakeDeepSeek, webSearchCompletion } from './helpers/fake-deepseek.js';

const CHAT = 'POST /chat/completions';
const BALANCE = 'GET /user/balance';
const NO_BALANCE = { status: 402, body: { error: { message: 'Insufficient Balance' } } };
const keyOf = (event) => event.key ?? event.event_key;

const start = async (t, config = { api_key: API_KEY }, prepare = () => {}) => {
  const api = await startFakeDeepSeek();
  prepare(api);
  const dir = await mkdtemp(join(tmpdir(), 'deepseek-app-'));
  const gladys = createFakeGladys({ config });
  const app = createApp(gladys, {
    baseUrl: api.url,
    sleep: async () => {},
    usageFile: join(dir, 'usage.json'),
    timeZone: 'Europe/Paris',
  });
  await gladys.connect();
  await app.whenReady();
  t.after(async () => {
    app.usage.stop();
    app.balance.stop();
    await gladys.disconnect?.();
    await api.close();
    await rm(dir, { recursive: true, force: true });
  });
  return { api, gladys, app };
};

test('connects: checks the key, the models and the balance without spending a token, status OK', async (t) => {
  const { api, gladys, app } = await start(t);
  assert.deepEqual(
    api.requests.map((r) => r.route),
    ['GET /models', BALANCE],
  );
  assert.equal(gladys.fake.connectionStatuses.at(-1).connected, true);
  assert.equal(app.balance.state().total, 4.87);
});

test('without a key: status explains it, nothing is called', async (t) => {
  const { api, gladys } = await start(t, {});
  assert.equal(api.requests.length, 0);
  const status = gladys.fake.connectionStatuses.at(-1);
  assert.equal(status.connected, false);
  assert.match(JSON.stringify(status), /platform\.deepseek\.com\/api_keys/);
});

test('answers the AI requests of the core with valid completions', async (t) => {
  const { api, gladys } = await start(t);
  const ack = await gladys.fake.aiChat({
    messages: [{ role: 'user', content: 'Bonjour' }],
    tools: [
      { type: 'function', function: { name: 'x', parameters: { type: 'object', properties: {} } } },
    ],
    tool_choice: 'auto',
    purpose: AI_CHAT_PURPOSES.CHAT,
  });
  assert.equal(ack.success, true, JSON.stringify(ack));
  assert.deepEqual(validateAiCompletion(ack.data), []);
  assert.equal(ack.data.choices[0].message.content, 'Bonjour !');
  const body = api.requests.filter((r) => r.route === CHAT).at(-1).body;
  assert.equal(body.tool_choice, 'auto');
  assert.deepEqual(body.thinking, { type: 'enabled' });
  assert.equal(body.reasoning_effort, 'low');
});

test('a spent balance: the ack fails, one error event, status explains, then recovery', async (t) => {
  const { api, gladys } = await start(t);
  for (let i = 0; i < 3; i += 1) {
    api.reply(CHAT, NO_BALANCE);
  }
  for (let i = 0; i < 3; i += 1) {
    const ack = await gladys.fake.aiChat({
      messages: [{ role: 'user', content: 'x' }],
      purpose: 'chat',
    });
    assert.equal(ack.success, false);
  }
  assert.equal(api.requests.filter((r) => r.route === CHAT).length, 3, 'never retried');
  await tick();
  const errors = gladys.fake.sceneEvents.filter((event) => keyOf(event) === TRIGGERS.ERROR);
  assert.equal(errors.length, 1, JSON.stringify(gladys.fake.sceneEvents));
  assert.equal(JSON.stringify(errors[0]).includes('balance'), true);
  const status = gladys.fake.connectionStatuses.at(-1);
  assert.equal(status.connected, false);
  assert.match(JSON.stringify(status), /solde du compte DeepSeek est épuisé/);
  const ack = await gladys.fake.aiChat({
    messages: [{ role: 'user', content: 'x' }],
    purpose: 'chat',
  });
  assert.equal(ack.success, true);
  await tick();
  assert.ok(gladys.fake.sceneEvents.some((event) => keyOf(event) === TRIGGERS.RECOVERED));
  assert.equal(gladys.fake.connectionStatuses.at(-1).connected, true);
});

test('the web search scene action returns its outputs', async (t) => {
  const { api, gladys } = await start(t);
  api.reply(CHAT, { status: 200, body: webSearchCompletion() });
  const ack = await gladys.fake.sceneAction(SCENE_ACTIONS.WEB_SEARCH, {
    question: 'Grève demain ?',
    deep: false,
  });
  assert.equal(ack.success, true, JSON.stringify(ack));
  assert.deepEqual(Object.keys(ack.data.outputs).sort(), ['answer', 'sources']);
  assert.match(ack.data.outputs.answer, /grève SNCF/);
  assert.match(ack.data.outputs.sources, /lemonde/);
});

test('the balance scene action reads the balance', async (t) => {
  const { gladys } = await start(t);
  const ack = await gladys.fake.sceneAction(SCENE_ACTIONS.GET_BALANCE, {});
  assert.equal(ack.success, true, JSON.stringify(ack));
  assert.deepEqual(ack.data.outputs, { balance: 4.87, currency: 'USD', available: true });
});

test('a balance below the alert amount fires the trigger once, again after a top-up', async (t) => {
  const low = (total) => ({
    status: 200,
    body: {
      is_available: true,
      balance_infos: [
        { currency: 'USD', total_balance: total, granted_balance: '0', topped_up_balance: total },
      ],
    },
  });
  const { api, gladys } = await start(t, { api_key: API_KEY, low_balance: 2 }, (fake) => {
    fake.reply(BALANCE, low('1.50'));
  });
  await tick();
  const lows = () =>
    gladys.fake.sceneEvents.filter((event) => keyOf(event) === LOW_BALANCE_TRIGGER);
  assert.equal(lows().length, 1);
  assert.match(JSON.stringify(lows()[0]), /1\.5/);
  api.reply(BALANCE, low('1.20'));
  await gladys.fake.sceneAction(SCENE_ACTIONS.GET_BALANCE, {});
  await tick();
  assert.equal(lows().length, 1, 'still low: no new event');
  api.reply(BALANCE, low('10.00'));
  await gladys.fake.sceneAction(SCENE_ACTIONS.GET_BALANCE, {});
  api.reply(BALANCE, low('0.90'));
  await gladys.fake.sceneAction(SCENE_ACTIONS.GET_BALANCE, {});
  await tick();
  assert.equal(lows().length, 2, 'after a top-up, the next fall fires again');
});

test('the test button answers with each model, its time and the balance', async (t) => {
  const { gladys } = await start(t, { api_key: API_KEY, fast_model: 'deepseek-v4-pro' });
  const ack = await gladys.fake.action(ACTIONS.TEST_CONNECTION, {});
  assert.equal(ack.success, true);
  const text = ack.data.message.fr;
  assert.match(text, /Discussion — DeepSeek V4\.1 Flash a répondu en/);
  assert.match(text, /Routeur — DeepSeek V4 Pro a répondu en/);
  assert.match(text, /Solde du compte : 4,87\s\$/);
});

test('the widget shows the balance and the costs, valid in every language', async (t) => {
  const { gladys } = await start(t);
  await gladys.fake.aiChat({
    messages: [{ role: 'user', content: 'x' }],
    purpose: AI_CHAT_PURPOSES.INTENT_CLASSIFICATION,
  });
  await gladys.fake.aiChat({ messages: [{ role: 'user', content: 'x' }], purpose: 'chat' });
  for (const language of ['en', 'fr', 'de', 'es']) {
    const ack = await gladys.fake.widgetGet(WIDGETS.USAGE, { language });
    assert.equal(ack.success, true);
    assert.deepEqual(validateWidgetContent(ack.data.content), [], language);
    const tiles = ack.data.content.components.filter((c) => c.type === 'value');
    assert.equal(tiles.length, 5);
    assert.match(String(tiles[0].value), /4[.,]87/);
    assert.equal(tiles[3].value, 2, 'two requests today');
  }
});

test('a new configuration is applied and checked at once', async (t) => {
  const { gladys, app } = await start(t);
  await gladys.fake.configUpdated({
    api_key: API_KEY,
    model: 'custom',
    custom_model: 'deepseek-does-not-exist',
  });
  assert.equal(app.getConfig().model, 'custom');
  const status = gladys.fake.connectionStatuses.at(-1);
  // An unlisted id is only a warning: DeepSeek still routes some old names.
  assert.equal(status.connected, true);
});

test('a key refused at startup shows on the status', async (t) => {
  const { gladys } = await start(t, { api_key: 'sk-revoked0000000' });
  const status = gladys.fake.connectionStatuses.at(-1);
  assert.equal(status.connected, false);
  assert.match(JSON.stringify(status), /DeepSeek a refusé la clé/);
});

test('a spent balance at startup shows on the status', async (t) => {
  const { gladys } = await start(t, { api_key: API_KEY }, (api) => {
    api.reply(BALANCE, {
      status: 200,
      body: { is_available: false, balance_infos: [{ currency: 'USD', total_balance: '0.00' }] },
    });
  });
  const status = gladys.fake.connectionStatuses.at(-1);
  assert.equal(status.connected, false);
  assert.match(JSON.stringify(status), /solde du compte DeepSeek est épuisé/);
});
