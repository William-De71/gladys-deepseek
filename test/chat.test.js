import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AI_CHAT_PURPOSES, validateAiCompletion } from '@gladysassistant/integration-sdk';
import { buildBody, createChatHandler, useOf } from '../src/chat.js';
import { normalizeConfig } from '../src/config.js';
import { createCatalog } from '../src/catalog.js';
import { createDeepSeekClient, ERROR_KINDS } from '../src/deepseek-api.js';
import { createReasoningStore } from '../src/reasoning.js';
import { API_KEY, completion, startFakeDeepSeek } from './helpers/fake-deepseek.js';

const CHAT = 'POST /chat/completions';
const TOOLS = [
  {
    type: 'function',
    function: { name: 'device_set_value', parameters: { type: 'object', properties: {} } },
  },
];
const IMAGE = {
  role: 'user',
  content: [
    { type: 'text', text: 'Que vois-tu ?' },
    { type: 'image_url', image_url: { url: 'data:image/png;base64,AA' } },
  ],
};
const TOOL_ANSWER = completion(
  {
    content: '',
    reasoning_content: 'Le salon : il faut allumer la lampe.',
    tool_calls: [
      {
        id: 'call_00_kw66qNnNto11',
        type: 'function',
        index: 0,
        function: { name: 'device_set_value', arguments: '{"value":1}' },
      },
    ],
  },
  { finish_reason: 'tool_calls' },
);

const setup = async (t, raw = {}) => {
  const api = await startFakeDeepSeek();
  t.after(api.close);
  const config = normalizeConfig({ api_key: API_KEY, ...raw });
  const client = createDeepSeekClient({
    getApiKey: () => config.api_key,
    baseUrl: api.url,
    sleep: async () => {},
  });
  const catalog = createCatalog({ fetchModels: () => client.models() });
  const reasoning = createReasoningStore();
  const recorded = { success: [], error: [], failures: [], successes: 0 };
  const usage = {
    recordSuccess: (entry) => recorded.success.push(entry),
    recordError: (entry) => recorded.error.push(entry),
  };
  const handler = createChatHandler({
    client,
    getConfig: () => config,
    catalog,
    reasoning,
    usage,
    onFailure: (err, context) => recorded.failures.push({ kind: err.kind, ...context }),
    onSuccess: () => {
      recorded.successes += 1;
    },
  });
  const chats = () => api.requests.filter((request) => request.route === CHAT);
  return { api, handler, recorded, config, catalog, reasoning, chats };
};

test('the router never thinks; the chat thinks at the configured level, with the tools', async (t) => {
  const { handler, recorded, chats } = await setup(t);
  await handler({
    messages: [
      { role: 'system', content: 'Classify' },
      { role: 'user', content: 'Allume' },
    ],
    purpose: AI_CHAT_PURPOSES.INTENT_CLASSIFICATION,
  });
  const router = chats()[0].body;
  assert.equal(router.model, 'deepseek-flash');
  assert.deepEqual(router.thinking, { type: 'disabled' });
  assert.equal(router.reasoning_effort, undefined);
  assert.equal(router.tools, undefined);

  const answer = await handler({
    messages: [{ role: 'user', content: 'Allume le salon' }],
    tools: TOOLS,
    tool_choice: 'required',
    max_tokens: 2000,
    purpose: AI_CHAT_PURPOSES.CHAT,
    categories: ['devices'],
  });
  const chat = chats()[1].body;
  assert.equal(chat.model, 'deepseek-flash');
  assert.deepEqual(chat.thinking, { type: 'enabled' });
  assert.equal(chat.reasoning_effort, 'low');
  assert.equal(chat.tool_choice, 'required');
  assert.equal(chat.max_tokens, 8192, 'the configured budget when the caller asks less');
  assert.equal(chat.purpose, undefined);
  assert.equal(chat.categories, undefined);
  assert.deepEqual(validateAiCompletion(answer), []);
  assert.deepEqual(
    recorded.success.map((entry) => entry.use),
    ['router', 'chat'],
  );
  assert.equal(recorded.success[1].usage.prompt_cache_hit_tokens, 1536);
  assert.ok(recorded.success[1].cost > 0, 'a cost is estimated for a known model');
  assert.equal(recorded.successes, 2);
});

test('the reasoning of an answer goes back with it, never to the core', async (t) => {
  const { api, handler, reasoning, chats } = await setup(t);
  api.reply(CHAT, { status: 200, body: TOOL_ANSWER });
  const first = await handler({
    messages: [{ role: 'user', content: 'Allume le salon' }],
    tools: TOOLS,
    purpose: 'chat',
  });
  const message = first.choices[0].message;
  assert.equal(message.reasoning_content, undefined, 'the core never sees the reasoning');
  assert.equal(message.tool_calls[0].id, 'call_00_kw66qNnNto11');
  assert.equal(reasoning.size(), 1);

  // The core sends the call back with its result: the reasoning is restored.
  await handler({
    messages: [
      { role: 'user', content: 'Allume le salon' },
      message,
      { role: 'tool', tool_call_id: 'call_00_kw66qNnNto11', content: '{"ok":true}' },
    ],
    tools: TOOLS,
    purpose: 'chat',
  });
  const second = chats()[1].body;
  assert.deepEqual(second.thinking, { type: 'enabled' });
  assert.equal(second.messages[1].role, 'assistant');
  assert.equal(second.messages[1].reasoning_content, 'Le salon : il faut allumer la lampe.');

  // The final answer of that turn is known too, by its text.
  await handler({
    messages: [
      { role: 'user', content: 'Allume le salon' },
      message,
      { role: 'tool', tool_call_id: 'call_00_kw66qNnNto11', content: '{"ok":true}' },
      { role: 'assistant', content: 'Bonjour !' },
      { role: 'user', content: 'Merci' },
    ],
    tools: TOOLS,
    purpose: 'chat',
  });
  const third = chats()[2].body;
  assert.deepEqual(third.thinking, { type: 'enabled' });
  assert.equal(third.messages[3].reasoning_content, '');
});

test('an earlier answer without known reasoning: the request is sent without thinking', async (t) => {
  const { handler, recorded, chats } = await setup(t);
  await handler({
    messages: [
      { role: 'user', content: 'Allume le salon' },
      { role: 'assistant', content: 'C’est fait (avant un redémarrage).' },
      { role: 'user', content: 'Et la cuisine ?' },
    ],
    tools: TOOLS,
    purpose: 'chat',
  });
  const body = chats()[0].body;
  assert.deepEqual(body.thinking, { type: 'disabled' });
  assert.equal(body.reasoning_effort, undefined);
  assert.equal(body.messages[1].reasoning_content, undefined);
  assert.equal(recorded.successes, 1);
  // Without tools, the history needs no reasoning: the chat still thinks.
  await handler({
    messages: [
      { role: 'user', content: 'Bonjour' },
      { role: 'assistant', content: 'Ancienne réponse' },
      { role: 'user', content: 'Résume' },
    ],
    purpose: 'chat',
  });
  assert.deepEqual(chats()[1].body.thinking, { type: 'enabled' });
});

test('a 400 about the reasoning is sent again once without thinking', async (t) => {
  const { api, handler, chats } = await setup(t);
  api.reply(CHAT, {
    status: 400,
    body: {
      error: {
        message: 'The reasoning_content in the thinking mode must be passed back to the API.',
        type: 'invalid_request_error',
      },
    },
  });
  const answer = await handler({
    messages: [{ role: 'user', content: 'Allume' }],
    tools: TOOLS,
    purpose: 'chat',
  });
  assert.equal(answer.choices[0].message.content, 'Bonjour !');
  assert.deepEqual(chats()[0].body.thinking, { type: 'enabled' });
  assert.deepEqual(chats()[1].body.thinking, { type: 'disabled' });
  assert.equal(chats()[1].body.reasoning_effort, undefined);
});

test('a 400 about tool_choice is sent again once without it', async (t) => {
  const { api, handler, chats } = await setup(t);
  api.reply(CHAT, {
    status: 400,
    body: { error: { message: 'tool_choice: `required` is not supported' } },
  });
  await handler({
    messages: [{ role: 'user', content: 'Allume' }],
    tools: TOOLS,
    tool_choice: 'required',
    purpose: 'chat',
  });
  assert.equal(chats().length, 2);
  const last = chats()[1].body;
  assert.equal(last.tool_choice, undefined);
  assert.deepEqual(last.thinking, { type: 'enabled' }, 'thinking kept');
});

test('the reasoning level and the output budget', () => {
  const body = (raw, extra = {}) =>
    buildBody(
      { messages: [], purpose: 'chat', ...extra },
      normalizeConfig({ api_key: 'k', ...raw }),
    ).body;
  assert.deepEqual(body({ reasoning: 'none' }).thinking, { type: 'disabled' });
  assert.equal(body({ reasoning: 'none' }).reasoning_effort, undefined);
  assert.equal(body({ reasoning: 'high' }).reasoning_effort, 'high');
  assert.equal(body({ reasoning: 'max' }).reasoning_effort, 'max');
  assert.equal(body({ max_tokens: 4096 }, { max_tokens: 30000 }).max_tokens, 30000);
  assert.equal(body({ max_tokens: 99999 }).max_tokens, 65536);
});

test('the purposes are counted as router, digest or chat', () => {
  assert.equal(useOf(AI_CHAT_PURPOSES.INTENT_CLASSIFICATION), 'router');
  assert.equal(useOf(AI_CHAT_PURPOSES.WEEKLY_DIGEST), 'digest');
  assert.equal(useOf(AI_CHAT_PURPOSES.CHAT), 'chat');
  assert.equal(useOf(undefined), 'chat');
});

test('no tools: neither tools nor tool_choice is sent', () => {
  const { body } = buildBody(
    { messages: [], tools: [], tool_choice: 'auto' },
    normalizeConfig({ api_key: 'k' }),
  );
  assert.equal(body.tools, undefined);
  assert.equal(body.tool_choice, undefined);
});

test('failures are thrown (the core names them), counted and reported', async (t) => {
  const { api, handler, recorded, chats } = await setup(t, { model: 'deepseek-v4-pro' });
  api.reply(CHAT, {
    status: 402,
    body: { error: { message: 'Insufficient Balance' } },
  });
  await assert.rejects(
    handler({ messages: [], purpose: 'chat' }),
    (err) => err.kind === ERROR_KINDS.BALANCE,
  );
  assert.deepEqual(recorded.failures, [{ kind: 'balance', use: 'chat', model: 'deepseek-v4-pro' }]);
  assert.equal(recorded.error[0].kind, 'balance');

  // V4 Pro reads no image: refused before any call.
  await assert.rejects(handler({ messages: [IMAGE], purpose: 'chat' }), /cannot read images/);
  assert.equal(chats().length, 1);
});

test('images go to V4.1 Flash, which reads them', async (t) => {
  const { handler, chats } = await setup(t);
  await handler({ messages: [IMAGE], purpose: 'chat' });
  const sent = chats()[0].body.messages[0].content;
  assert.equal(sent[1].type, 'image_url');
});

test('cut, refused and interrupted answers', async (t) => {
  const { api, handler } = await setup(t);
  api.reply(CHAT, {
    status: 200,
    body: completion({ content: '' }, { finish_reason: 'length' }),
  });
  await assert.rejects(handler({ messages: [], purpose: 'chat' }), /cut at max_tokens/);
  api.reply(CHAT, {
    status: 200,
    body: completion({ content: 'Le début' }, { finish_reason: 'length' }),
  });
  const answer = await handler({ messages: [], purpose: 'chat' });
  assert.equal(answer.choices[0].message.content, 'Le début');
  api.reply(CHAT, {
    status: 200,
    body: completion({ content: '' }, { finish_reason: 'content_filter' }),
  });
  await assert.rejects(
    handler({ messages: [], purpose: 'chat' }),
    (err) => err.kind === ERROR_KINDS.REQUEST && /content review/.test(err.message),
  );
  api.reply(CHAT, {
    status: 200,
    body: completion({ content: 'Je' }, { finish_reason: 'insufficient_system_resource' }),
  });
  await assert.rejects(
    handler({ messages: [], purpose: 'chat' }),
    (err) => err.kind === ERROR_KINDS.SERVER,
  );
});

test('a custom model without id fails without calling DeepSeek; its cost is not estimated', async (t) => {
  const { api, handler } = await setup(t, { fast_model: 'custom' });
  await assert.rejects(
    handler({ messages: [], purpose: AI_CHAT_PURPOSES.INTENT_CLASSIFICATION }),
    (err) => err.kind === ERROR_KINDS.MODEL,
  );
  assert.equal(api.requests.length, 0);
  const custom = await setup(t, { model: 'custom', custom_model: 'deepseek-v5-flash' });
  await custom.handler({ messages: [], purpose: 'chat' });
  assert.equal(custom.chats()[0].body.model, 'deepseek-v5-flash');
  assert.equal(custom.recorded.success[0].cost, null);
});
