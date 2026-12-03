import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { normalizeConfig, presetName } from '../src/config.js';
import { LANGUAGES } from '../src/i18n.js';
import { balanceTile, buildUsageWidget, USAGE_URL } from '../src/widgets.js';

// Sunday 2026-11-01, 17:00 UTC: off-peak until Monday 01:00 UTC (02:00 in Paris).
const NOW = Date.UTC(2026, 10, 1, 17, 0, 0);
const day = (date, tokens, cost) => ({ date, tokens, cost_micro: cost });
const snapshot = {
  today_key: '2026-11-01',
  today: {
    requests: 42,
    errors: 2,
    prompt_tokens: 180_000,
    completion_tokens: 12_400,
    cached_tokens: 150_000,
    cost_micro: 23_400,
    uncosted: 0,
    by_use: {},
  },
  month: {
    requests: 420,
    errors: 2,
    prompt_tokens: 1_800_000,
    completion_tokens: 124_000,
    cached_tokens: 1_500_000,
    cost_micro: 612_000,
    uncosted: 0,
  },
  days: [
    day('2026-10-30', 95_000, 10_000),
    day('2026-10-31', 240_000, 30_000),
    day('2026-11-01', 192_400, 23_400),
  ],
  last_request: { at: NOW - 120_000, use: 'chat', model: 'deepseek-flash', ms: 1400, ok: true },
  last_error: {
    at: NOW - 3_600_000,
    use: 'router',
    model: 'deepseek-flash',
    kind: 'rate_limit',
    message: 'HTTP 429',
  },
};
const empty = {
  today_key: '2026-11-01',
  today: { requests: 0, errors: 0, prompt_tokens: 0, completion_tokens: 0, cost_micro: 0 },
  month: { requests: 0, errors: 0, prompt_tokens: 0, completion_tokens: 0, cost_micro: 0 },
  days: [],
  last_request: null,
  last_error: null,
};
const BALANCE = { available: true, currency: 'USD', total: 4.87, at: NOW - 60_000 };

const budget = (content) => {
  const count = (types) => content.components.filter((c) => types.includes(c.type)).length;
  assert.ok(content.components.length <= 8, `${content.components.length} components`);
  assert.ok(count(['value', 'gauge']) <= 6);
  assert.ok(count(['text']) <= 2);
  assert.ok(count(['chart', 'card-list', 'image']) <= 1);
  assert.ok(count(['status']) <= 1);
  assert.ok(count(['button']) <= 4);
};

test('every state gives a valid content within the budget, in every language', () => {
  const configured = normalizeConfig({ api_key: 'k' });
  const cases = [
    { snapshot, config: configured, failing: null, balance: BALANCE },
    { snapshot, config: configured, failing: { kind: 'auth', since: NOW - 600_000 } },
    { snapshot: empty, config: configured, failing: null },
    {
      snapshot,
      config: configured,
      failing: null,
      balance: { ...BALANCE, available: false, total: 0 },
    },
    {
      snapshot,
      config: normalizeConfig({ api_key: 'k' }),
      failing: null,
      balance: { ...BALANCE, currency: 'CNY', total: 123456.78 },
    },
    { snapshot, config: normalizeConfig(), failing: null, balance: BALANCE },
    {
      snapshot,
      config: normalizeConfig({
        api_key: 'k',
        model: 'custom',
        custom_model: 'deepseek-v5-flash-experimental-preview-2027',
      }),
      failing: null,
    },
  ];
  for (const language of LANGUAGES) {
    for (const options of cases) {
      const content = buildUsageWidget({
        ...options,
        modelName: presetName,
        language,
        now: NOW,
        timeZone: 'Europe/Paris',
      });
      assert.deepEqual(validateWidgetContent(content), [], language);
      budget(content);
    }
  }
});

test('the balance, the costs, the tokens per day, the price of the hour, the failing state', () => {
  const content = buildUsageWidget({
    snapshot,
    config: normalizeConfig({ api_key: 'k', fast_model: 'deepseek-v4-pro' }),
    failing: { kind: 'rate_limit', since: NOW - 600_000 },
    balance: BALANCE,
    modelName: presetName,
    language: 'fr',
    now: NOW,
    timeZone: 'Europe/Paris',
  });
  const tiles = content.components.filter((c) => c.type === 'value');
  assert.deepEqual(
    tiles.map((tile) => String(tile.value).replace(/\s/g, ' ')),
    ['4,87 $', '0,0234 $', '0,612 $', '42', '2'],
  );
  assert.equal(tiles[4].color, 'warning');
  const chart = content.components.find((c) => c.type === 'chart');
  assert.equal(chart.unit, 'k');
  assert.deepEqual(
    chart.series[0].points.map((point) => point.v),
    [95, 240, 192.4],
  );
  const status = content.components.find((c) => c.type === 'status');
  assert.equal(status.items[0].color, 'danger');
  assert.match(status.items[0].value, /En erreur depuis 17:50/);
  assert.equal(status.items[1].value, 'DeepSeek V4.1 Flash · DeepSeek V4 Pro');
  assert.match(status.items[2].value, /Heures creuses \(½\) jusqu’à 02:00/);
  assert.equal(status.items[2].color, 'success');
  assert.match(status.items[3].value, /discussion, il y a 2 min \(1,4 s\)/);
  assert.match(status.items[4].value, /saturé/);
  const link = content.components.find((c) => c.type === 'button');
  assert.equal(link.link.url, USAGE_URL);
});

test('peak hours show in the status', () => {
  const peak = Date.UTC(2026, 11, 2, 7, 0, 0);
  const content = buildUsageWidget({
    snapshot,
    config: normalizeConfig({ api_key: 'k' }),
    failing: null,
    language: 'en',
    now: peak,
    timeZone: 'UTC',
  });
  const status = content.components.find((c) => c.type === 'status');
  const row = status.items.find((item) => /Peak until 10:00/.test(item.value));
  assert.ok(row, JSON.stringify(status.items));
  assert.equal(row.color, 'warning');
});

test('the balance tile: colored, hidden when unknown or old; a spent balance in the status', () => {
  assert.equal(balanceTile(null, 1, NOW, 'en'), null);
  assert.equal(balanceTile({ ...BALANCE, at: NOW - 25 * 3600_000 }, 1, NOW, 'en'), null);
  assert.equal(balanceTile({ ...BALANCE, total: null }, 1, NOW, 'en'), null);
  assert.equal(balanceTile(BALANCE, 1, NOW, 'en').color, 'success');
  assert.equal(balanceTile(BALANCE, 5, NOW, 'en').color, 'warning');
  assert.equal(balanceTile({ ...BALANCE, total: 0 }, 0, NOW, 'en').color, 'danger');
  const content = buildUsageWidget({
    snapshot,
    config: normalizeConfig({ api_key: 'k' }),
    failing: null,
    balance: { ...BALANCE, available: false, total: 0 },
    language: 'de',
    now: NOW,
  });
  const status = content.components.find((c) => c.type === 'status');
  assert.equal(status.items[0].value, 'Guthaben leer');
});

test('without a key: a message instead of the chart, no balance tile', () => {
  const content = buildUsageWidget({
    snapshot,
    config: normalizeConfig(),
    failing: null,
    balance: BALANCE,
    language: 'en',
    now: NOW,
  });
  assert.ok(content.components.some((c) => c.type === 'text' && c.variant === 'body'));
  assert.ok(!content.components.some((c) => c.type === 'chart'));
  assert.equal(content.components.filter((c) => c.type === 'value').length, 4);
});
