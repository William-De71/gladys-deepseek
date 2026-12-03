// -----------------------------------------------------------------------------
// The price of a request, estimated from the `usage` DeepSeek returns and the
// prices of "Models & Pricing" (api-docs.deepseek.com, read on 2026-12-03).
//
// DeepSeek bills three kinds of tokens: input served from the context cache
// (`prompt_cache_hit_tokens`), other input (`prompt_cache_miss_tokens`) and
// output (`completion_tokens`, reasoning included). Off-peak hours are half
// price. Peak hours are 01:00-04:00 and 06:00-10:00 UTC, Monday to Friday,
// except Chinese public holidays — which are not known here: on those days
// the estimate counts the peak price, twice the real one. The balance read
// from the account stays the reference.
//
// The web tools are free since 2026-11-18: their results are input tokens.
// -----------------------------------------------------------------------------

import { MODELS } from './config.js';

const HOUR_MS = 3600_000;
/** Peak hours, UTC: [start, end). */
const PEAK_HOURS = [
  [1, 4],
  [6, 10],
];
/** Off-peak hours are half price. */
export const OFF_PEAK_FACTOR = 0.5;

/**
 * @description Whether an instant falls in the peak hours (holidays aside).
 * @param {number} instant - The instant (ms).
 * @returns {boolean} True in the peak hours.
 */
export function isPeak(instant) {
  const date = new Date(instant);
  const weekday = date.getUTCDay();
  if (weekday === 0 || weekday === 6) {
    return false;
  }
  const hour = date.getUTCHours();
  return PEAK_HOURS.some(([start, end]) => hour >= start && hour < end);
}

/**
 * @description The next time the price changes (peak <-> off-peak).
 * @param {number} instant - Now (ms).
 * @returns {number} The instant of the change (ms), on a whole UTC hour.
 */
export function nextPriceChange(instant) {
  const peak = isPeak(instant);
  let at = Math.floor(instant / HOUR_MS) * HOUR_MS + HOUR_MS;
  // The longest stretch is the weekend: from Friday 10:00 to Monday 01:00.
  for (let hours = 0; hours < 24 * 4; hours += 1) {
    if (isPeak(at) !== peak) {
      return at;
    }
    at += HOUR_MS;
  }
  return at;
}

/**
 * @description A count of tokens.
 * @param {unknown} value - The value.
 * @returns {number} A non-negative integer.
 */
function tokens(value) {
  const number = Math.round(Number(value));
  return Number.isFinite(number) && number > 0 ? number : 0;
}

/**
 * @description The estimated price of one answer, in USD.
 * @param {string|null} model - The model id.
 * @param {object} usage - The `usage` of the answer.
 * @param {number} instant - When it was made (ms).
 * @returns {number|null} USD, null for a model whose price is not known.
 */
export function costOf(model, usage, instant) {
  const price = MODELS[model]?.price;
  if (!price || !usage || typeof usage !== 'object') {
    return null;
  }
  const hit = tokens(usage.prompt_cache_hit_tokens ?? usage.prompt_tokens_details?.cached_tokens);
  const miss =
    usage.prompt_cache_miss_tokens !== undefined
      ? tokens(usage.prompt_cache_miss_tokens)
      : Math.max(0, tokens(usage.prompt_tokens) - hit);
  const out = tokens(usage.completion_tokens);
  const factor = isPeak(instant) ? 1 : OFF_PEAK_FACTOR;
  return ((hit * price.hit + miss * price.miss + out * price.out) * factor) / 1e6;
}
