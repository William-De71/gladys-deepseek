import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costOf, isPeak, nextPriceChange } from '../src/pricing.js';

// Wednesday 2026-12-02, Saturday 2026-12-05 (UTC).
const at = (iso) => Date.parse(iso);

test('peak hours: 01-04 and 06-10 UTC on weekdays', () => {
  assert.equal(isPeak(at('2026-12-02T00:59:59Z')), false);
  assert.equal(isPeak(at('2026-12-02T01:00:00Z')), true);
  assert.equal(isPeak(at('2026-12-02T03:59:59Z')), true);
  assert.equal(isPeak(at('2026-12-02T04:00:00Z')), false);
  assert.equal(isPeak(at('2026-12-02T06:30:00Z')), true);
  assert.equal(isPeak(at('2026-12-02T10:00:00Z')), false);
  assert.equal(isPeak(at('2026-12-05T07:00:00Z')), false, 'Saturday');
  assert.equal(isPeak(at('2026-12-06T02:00:00Z')), false, 'Sunday');
});

test('the next price change', () => {
  assert.equal(nextPriceChange(at('2026-12-02T00:20:00Z')), at('2026-12-02T01:00:00Z'));
  assert.equal(nextPriceChange(at('2026-12-02T02:00:00Z')), at('2026-12-02T04:00:00Z'));
  assert.equal(nextPriceChange(at('2026-12-02T04:10:00Z')), at('2026-12-02T06:00:00Z'));
  // Friday after 10:00: off-peak until Monday 01:00.
  assert.equal(nextPriceChange(at('2026-12-04T11:00:00Z')), at('2026-12-07T01:00:00Z'));
});

test('the cost of an answer, peak and off-peak, cache hits apart', () => {
  const usage = {
    prompt_tokens: 1_000_000,
    prompt_cache_hit_tokens: 600_000,
    prompt_cache_miss_tokens: 400_000,
    completion_tokens: 100_000,
  };
  // Flash, peak: 0.6 M × 0.006 + 0.4 M × 0.30 + 0.1 M × 1.20 = 0.0036 + 0.12 + 0.12.
  assert.ok(Math.abs(costOf('deepseek-flash', usage, at('2026-12-02T07:00:00Z')) - 0.2436) < 1e-9);
  assert.ok(Math.abs(costOf('deepseek-flash', usage, at('2026-12-02T12:00:00Z')) - 0.1218) < 1e-9);
  // Pro, peak: 0.6 × 0.044 + 0.4 × 1.32 + 0.1 × 3.96 = 0.0264 + 0.528 + 0.396.
  assert.ok(Math.abs(costOf('deepseek-v4-pro', usage, at('2026-12-02T02:00:00Z')) - 0.9504) < 1e-9);
  // Without the miss count, prompt minus hits.
  assert.ok(
    Math.abs(
      costOf(
        'deepseek-flash',
        {
          prompt_tokens: 1_000_000,
          prompt_tokens_details: { cached_tokens: 0 },
          completion_tokens: 0,
        },
        at('2026-12-02T07:00:00Z'),
      ) - 0.3,
    ) < 1e-9,
  );
  assert.equal(costOf('deepseek-v5-flash', usage, 0), null);
  assert.equal(costOf('deepseek-flash', null, 0), null);
});
