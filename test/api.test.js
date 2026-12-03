import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createDeepSeekClient,
  DeepSeekError,
  ERROR_KINDS,
  errorMessageOf,
  kindOf,
  maskKeys,
  parseRetryAfter,
  readBalance,
} from '../src/deepseek-api.js';
import { API_KEY, MODELS, startFakeDeepSeek } from './helpers/fake-deepseek.js';

const CHAT = 'POST /chat/completions';

const client = (api, options = {}) => {
  const waits = [];
  const instance = createDeepSeekClient({
    getApiKey: () => options.key ?? API_KEY,
    baseUrl: api.url,
    sleep: async (ms) => {
      waits.push(ms);
    },
    now: () => 1_000_000,
    ...options,
  });
  return { instance, waits };
};

test('sends the key as a Bearer token and returns the JSON bodies', async (t) => {
  const api = await startFakeDeepSeek();
  t.after(api.close);
  const { instance } = client(api);
  const body = await instance.chat({
    model: 'deepseek-flash',
    messages: [{ role: 'user', content: 'hi' }],
  });
  assert.equal(body.choices[0].message.content, 'Bonjour !');
  const sent = api.requests[0];
  assert.equal(sent.authorization, `Bearer ${API_KEY}`);
  assert.equal(sent.body.model, 'deepseek-flash');
  assert.deepEqual(await instance.models(), MODELS);
  assert.deepEqual(await instance.balance(), {
    available: true,
    currency: 'USD',
    total: 4.87,
    granted: 0,
    toppedUp: 4.87,
  });
  assert.deepEqual(
    api.requests.map((request) => request.route),
    [CHAT, 'GET /models', 'GET /user/balance'],
  );
});

test('no key: fails before any request', async (t) => {
  const api = await startFakeDeepSeek();
  t.after(api.close);
  const { instance } = client(api, { key: '' });
  await assert.rejects(
    instance.chat({}),
    (err) => err instanceof DeepSeekError && err.kind === ERROR_KINDS.AUTH,
  );
  assert.equal(api.requests.length, 0);
});

test('HTTP failures become error kinds, the key never in the message', async (t) => {
  const api = await startFakeDeepSeek();
  t.after(api.close);
  const { instance } = client(api, { key: 'sk-wrongkey123456' });
  await assert.rejects(
    instance.chat({}),
    (err) =>
      err.kind === ERROR_KINDS.AUTH &&
      /HTTP 401: Authentication Fails/.test(err.message) &&
      !err.message.includes('wrongkey'),
  );
  const good = client(api).instance;
  api.reply(CHAT, {
    status: 402,
    body: {
      error: {
        message: 'Insufficient Balance',
        type: 'unknown_error',
        code: 'invalid_request_error',
      },
    },
  });
  await assert.rejects(good.chat({}), (err) => err.kind === ERROR_KINDS.BALANCE);
  api.reply(CHAT, {
    status: 400,
    body: { error: { message: 'Model Not Exist', type: 'invalid_request_error' } },
  });
  await assert.rejects(good.chat({}), (err) => err.kind === ERROR_KINDS.MODEL);
  api.reply(CHAT, {
    status: 400,
    body: { error: { message: 'Content Exists Risk', type: 'invalid_request_error' } },
  });
  await assert.rejects(good.chat({}), (err) => err.kind === ERROR_KINDS.REQUEST);
  assert.equal(api.requests.length, 4, 'a refused request is never retried');
  api.reply(CHAT, { status: 200, body: 'not json' });
  // Not JSON: a server fault, retried like a 5xx (here without retry).
  await assert.rejects(good.chat({}, { retries: false }), (err) => err.kind === ERROR_KINDS.SERVER);
  api.reply('GET /user/balance', { status: 200, body: { balance_infos: [] } });
  await assert.rejects(good.balance(), (err) => err.kind === ERROR_KINDS.SERVER);
});

test('the keep-alive lines before the JSON are skipped', async (t) => {
  const api = await startFakeDeepSeek();
  t.after(api.close);
  const { instance } = client(api);
  api.reply(CHAT, {
    status: 200,
    body: `\n\n\n${JSON.stringify({ id: 'x', choices: [{ message: { content: 'ok' } }] })}`,
  });
  const body = await instance.chat({});
  assert.equal(body.choices[0].message.content, 'ok');
});

test('a generation that fails after the 200 is a server error, retried', async (t) => {
  const api = await startFakeDeepSeek();
  t.after(api.close);
  const { instance, waits } = client(api, { now: Date.now });
  api.reply(CHAT, {
    status: 200,
    body: {
      error: {
        type: 'api_error',
        message: 'The model failed to generate a complete response. Please retry.',
      },
      usage: { prompt_tokens: 10, completion_tokens: 0 },
    },
  });
  const body = await instance.chat({});
  assert.equal(body.choices[0].message.content, 'Bonjour !');
  assert.deepEqual(waits, [1000]);
});

test('429 and 5xx are retried with Retry-After or backoff, then give up', async (t) => {
  const api = await startFakeDeepSeek();
  t.after(api.close);
  const { instance, waits } = client(api, { now: Date.now });
  api.reply(CHAT, {
    status: 429,
    body: { error: { message: 'Rate Limit Reached' } },
    headers: { 'Retry-After': '2' },
  });
  api.reply(CHAT, { status: 503, body: { error: { message: 'Server Overloaded' } } });
  const body = await instance.chat({});
  assert.equal(body.choices[0].message.content, 'Bonjour !');
  assert.deepEqual(waits, [2000, 2000]);
  for (let i = 0; i < 3; i += 1) {
    api.reply(CHAT, { status: 500, body: { error: { message: 'Server Error' } } });
  }
  await assert.rejects(instance.chat({}), (err) => err.kind === ERROR_KINDS.SERVER);
  assert.equal(api.requests.length, 6);
  // The key check never retries.
  api.reply('GET /models', { status: 503, body: { error: { message: 'busy' } } });
  await assert.rejects(instance.models(), (err) => err.kind === ERROR_KINDS.SERVER);
  assert.equal(api.requests.length, 7);
});

test('a wait that would not fit in the deadline fails at once with the real reason', async (t) => {
  const api = await startFakeDeepSeek();
  t.after(api.close);
  const { instance, waits } = client(api, { now: Date.now });
  api.reply(CHAT, {
    status: 429,
    body: { error: { message: 'Rate Limit Reached' } },
    headers: { 'Retry-After': '3600' },
  });
  await assert.rejects(
    instance.chat({}, { timeoutMs: 18_000 }),
    (err) => err.kind === ERROR_KINDS.RATE_LIMIT && /Rate Limit/.test(err.message),
  );
  assert.deepEqual(waits, []);
});

test('an unreachable API and a timeout are named as such', async () => {
  const unreachable = createDeepSeekClient({
    getApiKey: () => 'k',
    baseUrl: 'http://127.0.0.1:9',
    sleep: async () => {},
  });
  await assert.rejects(
    unreachable.chat({}, { retries: false }),
    (err) => err.kind === ERROR_KINDS.UNREACHABLE,
  );
  const slow = createDeepSeekClient({
    getApiKey: () => 'k',
    fetchImpl: (url, { signal }) =>
      new Promise((resolve, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason)),
      ),
  });
  // AbortSignal.timeout does not keep the process alive: this timer does.
  const hold = setTimeout(() => {}, 1000);
  await assert.rejects(
    slow.chat({}, { timeoutMs: 50, retries: false }),
    (err) => err.kind === ERROR_KINDS.TIMEOUT,
  );
  clearTimeout(hold);
});

test('kinds, error bodies, keys, balances and Retry-After are read safely', () => {
  assert.equal(kindOf(401), 'auth');
  assert.equal(kindOf(400, 'authentication_error'), 'auth');
  assert.equal(kindOf(402), 'balance');
  assert.equal(kindOf(400, null, 'Insufficient Balance'), 'balance');
  assert.equal(kindOf(404), 'model');
  assert.equal(kindOf(400, null, 'Model Not Exist'), 'model');
  assert.equal(kindOf(408), 'timeout');
  assert.equal(kindOf(504), 'timeout');
  assert.equal(kindOf(429), 'rate_limit');
  assert.equal(kindOf(500), 'server');
  assert.equal(kindOf(503), 'server');
  assert.equal(kindOf(422), 'request');
  assert.equal(kindOf(400, null, 'Content Exists Risk'), 'request');
  assert.equal(maskKeys('key sk-abc123XYZ789 refused'), 'key sk-*** refused');
  assert.equal(
    errorMessageOf({ error: { message: 'Bearer abc.def is invalid' } }),
    'Bearer *** is invalid',
  );
  assert.equal(errorMessageOf('x'.repeat(500)).length, 300);
  assert.equal(parseRetryAfter('3'), 3000);
  assert.equal(parseRetryAfter(new Date(10_000).toUTCString(), 4000), 6000);
  assert.equal(parseRetryAfter('soon'), null);
  assert.equal(parseRetryAfter(null), null);
  // The example of the API reference: a CNY account.
  assert.deepEqual(
    readBalance({
      is_available: true,
      balance_infos: [
        {
          currency: 'CNY',
          total_balance: '110.00',
          granted_balance: '10.00',
          topped_up_balance: '100.00',
        },
      ],
    }),
    { available: true, currency: 'CNY', total: 110, granted: 10, toppedUp: 100 },
  );
  // Two currencies: USD first, the cost estimates are in USD.
  assert.equal(
    readBalance({
      is_available: false,
      balance_infos: [
        { currency: 'CNY', total_balance: '0.00' },
        { currency: 'USD', total_balance: '0.00' },
      ],
    }).currency,
    'USD',
  );
  assert.equal(readBalance({ balance_infos: [] }), null);
  assert.equal(readBalance(null), null);
});
