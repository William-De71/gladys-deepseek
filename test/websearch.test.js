import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig } from '../src/config.js';
import { createDeepSeekClient, ERROR_KINDS } from '../src/deepseek-api.js';
import {
  createWebSearchHandler,
  formatSources,
  readAnswer,
  systemMessage,
  wantsDeep,
} from '../src/websearch.js';
import {
  API_KEY,
  completion,
  startFakeDeepSeek,
  webSearchCompletion,
} from './helpers/fake-deepseek.js';

const ROUTE = 'POST /chat/completions';
// Thursday 2026-12-03, 18:30 UTC.
const NOW = Date.UTC(2026, 11, 3, 18, 30);

const setup = async (t, raw = {}) => {
  const api = await startFakeDeepSeek();
  t.after(api.close);
  const config = normalizeConfig({ api_key: API_KEY, ...raw });
  const client = createDeepSeekClient({
    getApiKey: () => config.api_key,
    baseUrl: api.url,
    sleep: async () => {},
  });
  const seen = { success: [], failures: [] };
  const handler = createWebSearchHandler({
    client,
    getConfig: () => config,
    usage: { recordSuccess: (e) => seen.success.push(e), recordError: () => {} },
    onFailure: (err) => seen.failures.push(err.kind),
    now: () => NOW,
    timeZone: 'Europe/Paris',
  });
  return { api, handler, seen };
};

test('asks V4.1 Flash with the web search tool, thinking off, and returns the declared outputs', async (t) => {
  // Even with V4 Pro as the chat model: only Flash has the web tools.
  const { api, handler, seen } = await setup(t, { model: 'deepseek-v4-pro' });
  api.reply(ROUTE, { status: 200, body: webSearchCompletion() });
  const outputs = await handler({ question: 'Grève SNCF demain ?', instructions: 'Une phrase.' });
  assert.deepEqual(Object.keys(outputs).sort(), ['answer', 'sources']);
  assert.equal(outputs.answer, 'La grève SNCF est reconduite demain, avec un TGV sur deux.');
  // The cited page first, with the title of its search result.
  assert.equal(
    outputs.sources,
    'Le Monde — https://www.lemonde.fr/a\nFrance Info — https://www.francetvinfo.fr/b',
  );
  const { body } = api.requests[0];
  assert.equal(body.model, 'deepseek-flash');
  assert.deepEqual(body.tools, [{ type: 'deepseek_web_search' }]);
  assert.equal(body.tool_choice, undefined, 'a web tool cannot be forced');
  assert.deepEqual(body.thinking, { type: 'disabled' });
  assert.equal(body.reasoning_effort, undefined);
  assert.equal(body.messages[1].content, 'Grève SNCF demain ?');
  assert.match(
    body.messages[0].content,
    /plain text[\s\S]*Thursday 2026-12-03[\s\S]*\nUne phrase\.$/,
  );
  assert.equal(seen.success[0].use, 'web');
  assert.ok(seen.success[0].cost > 0);
});

test('the deep search thinks', async (t) => {
  const { api, handler } = await setup(t);
  await handler({ question: 'x', deep: true });
  assert.deepEqual(api.requests[0].body.thinking, { type: 'enabled' });
  assert.equal(api.requests[0].body.reasoning_effort, 'high');
  assert.equal(wantsDeep('true'), true);
  assert.equal(wantsDeep('oui'), true);
  assert.equal(wantsDeep(false), false);
  assert.equal(wantsDeep(undefined), false);
  assert.equal(wantsDeep('false'), false);
});

test('empty question, failures, refused and empty answers', async (t) => {
  const { api, handler, seen } = await setup(t);
  await assert.rejects(handler({ question: '   ' }), /empty/);
  api.reply(ROUTE, { status: 402, body: { error: { message: 'Insufficient Balance' } } });
  await assert.rejects(handler({ question: 'x' }), (err) => err.kind === ERROR_KINDS.BALANCE);
  api.reply(ROUTE, {
    status: 200,
    body: completion({ content: '' }, { finish_reason: 'content_filter' }),
  });
  await assert.rejects(handler({ question: 'x' }), (err) => err.kind === ERROR_KINDS.REQUEST);
  api.reply(ROUTE, { status: 200, body: completion({ content: '' }) });
  await assert.rejects(handler({ question: 'x' }), /no text/);
  assert.deepEqual(seen.failures, ['balance', 'request', 'server']);
});

test('answers without sources, opened pages and long source lists are read', () => {
  assert.deepEqual(readAnswer(completion({ content: ' Oui [1]. ' })), {
    answer: 'Oui.',
    sources: [],
    searches: 0,
  });
  assert.deepEqual(readAnswer(null), { answer: '', sources: [], searches: 0 });
  const read = readAnswer(
    completion({
      content: 'Voilà.',
      server_tool_calls: [
        {
          index: 0,
          calls: [
            {
              type: 'deepseek_web_search',
              action: { type: 'open_page', url: 'https://e.x/page' },
              status: 'completed',
              page: { url: 'https://e.x/page', title: 'Page' },
            },
            { action: { type: 'search' }, status: 'failed', sources: [{ url: 'ftp://x' }] },
          ],
        },
      ],
    }),
  );
  assert.deepEqual(read.sources, [{ title: 'Page', url: 'https://e.x/page' }]);
  assert.equal(read.searches, 0, 'a failed search does not count');
  const many = Array.from({ length: 8 }, (_, i) => ({ title: `T${i}`, url: `https://e.x/${i}` }));
  assert.equal(formatSources(many).split('\n').length, 5);
  assert.equal(formatSources([{ title: '', url: 'https://e.x' }]), 'https://e.x');
  assert.match(systemMessage('', NOW, 'UTC'), /Today is Thursday 2026-12-03 \(time zone UTC\)\.$/);
});
