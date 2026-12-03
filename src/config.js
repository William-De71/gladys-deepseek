// -----------------------------------------------------------------------------
// Integration configuration.
//
// Filled in by the administrator in Gladys from the `config_schema` of the
// manifest; the SDK fetches it (`gladys.getConfig()`) and notifies every
// change (`gladys.onConfigUpdated()`). This module provides the defaults and
// normalizes what arrives, so the rest of the code never deals with
// `undefined`, a number typed as a string, or a model the select no longer
// offers.
// -----------------------------------------------------------------------------

/**
 * The models offered in the Configuration screen, with what the DeepSeek docs
 * say about them (api-docs.deepseek.com, "Models & Pricing", "Thinking Mode",
 * "List Models", read on 2026-12-03). `deepseek-flash` is an alias that
 * DeepSeek moves to each new Flash version (V4.1-Flash-1017 today);
 * `deepseek-v4-pro` names one model. "Other model" covers the successors.
 *
 *   - `name`     the display name;
 *   - `images`   it reads the images of the chat (Pro does not: 400);
 *   - `webTools` it has the server web tools (`deepseek_web_search`);
 *   - `maxOutput` the largest `max_tokens` (384K for both);
 *   - `price`    USD per million tokens, peak hours: `hit` (input served from
 *                the context cache), `miss` (other input), `out` (output,
 *                reasoning included). Off-peak hours are half (pricing.js).
 */
export const MODELS = {
  'deepseek-flash': {
    name: 'DeepSeek V4.1 Flash',
    images: true,
    webTools: true,
    maxOutput: 393_216,
    price: { hit: 0.006, miss: 0.3, out: 1.2 },
  },
  'deepseek-v4-pro': {
    name: 'DeepSeek V4 Pro',
    images: false,
    webTools: false,
    maxOutput: 393_216,
    price: { hit: 0.044, miss: 1.32, out: 3.96 },
  },
};

/** The values of each select, in the order of the manifest. */
export const CHAT_MODELS = ['deepseek-flash', 'deepseek-v4-pro'];
export const ROUTER_MODELS = ['deepseek-flash', 'deepseek-v4-pro'];

export const CUSTOM_MODEL = 'custom';

/**
 * The reasoning levels of the configuration (`reasoning` select): `none`
 * turns the thinking mode off; `low`, `high` and `max` are the three efforts
 * of the API (medium and xhigh are only aliases of high).
 */
export const REASONING_LEVELS = ['none', 'low', 'high', 'max'];

/** A DeepSeek model id typed by hand. */
const MODEL_ID_PATTERN = /^[a-z0-9][a-z0-9._:-]{0,63}$/;

/** Bounds of the `max_tokens` field, mirrored by the manifest. */
export const MAX_TOKENS_MIN = 1024;
export const MAX_TOKENS_MAX = 65_536;

/** Bounds of the `low_balance` field (account currency), mirrored by the manifest. */
export const LOW_BALANCE_MAX = 1000;

// Defaults: they MUST stay consistent with the `default` values declared in
// the `config_schema` of the manifest (test/manifest.test.js checks it).
export const DEFAULT_CONFIG = {
  // The DeepSeek API key. A `secret` field: no default, never logged.
  api_key: '',
  // The model of the chat, the scene `ai.ask` action and the weekly digest.
  model: 'deepseek-flash',
  // The model of the intent router, which runs before every chat turn and must
  // answer within 20 s (always without thinking).
  fast_model: 'deepseek-flash',
  // The id used by a select set to "custom".
  custom_model: '',
  // How hard the chat model thinks.
  reasoning: 'low',
  // Output budget of one answer, reasoning included.
  max_tokens: 8192,
  // The `low_balance` scene trigger fires when the balance falls below this
  // amount (in the currency of the account); 0 turns it off.
  low_balance: 1,
};

/**
 * @description Merge the user config with the defaults.
 * @param {Record<string, unknown>} [raw] - Config returned by the SDK.
 * @returns {object} The normalized config.
 */
export function normalizeConfig(raw = {}) {
  const config = { ...DEFAULT_CONFIG, ...(raw ?? {}) };
  const customModel = String(config.custom_model ?? '').trim();
  return {
    api_key: String(config.api_key ?? '').trim(),
    model: pickModel(config.model, CHAT_MODELS, DEFAULT_CONFIG.model),
    fast_model: pickModel(config.fast_model, ROUTER_MODELS, DEFAULT_CONFIG.fast_model),
    custom_model: MODEL_ID_PATTERN.test(customModel) ? customModel : '',
    reasoning: REASONING_LEVELS.includes(config.reasoning)
      ? config.reasoning
      : DEFAULT_CONFIG.reasoning,
    max_tokens: clampNumber(config.max_tokens, MAX_TOKENS_MIN, MAX_TOKENS_MAX, {
      fallback: DEFAULT_CONFIG.max_tokens,
      integer: true,
    }),
    low_balance: clampNumber(config.low_balance, 0, LOW_BALANCE_MAX, {
      fallback: DEFAULT_CONFIG.low_balance,
    }),
  };
}

/**
 * @description The model id to call for a select value.
 * @param {object} config - The normalized config.
 * @param {'model'|'fast_model'} key - Which select.
 * @returns {string|null} The API model id, null when "custom" has no id.
 */
export function resolveModel(config, key) {
  const value = config[key];
  if (value === CUSTOM_MODEL) {
    return config.custom_model || null;
  }
  return value;
}

/**
 * @description The display name of a model id.
 * @param {string} id - An API model id.
 * @returns {string} "DeepSeek V4.1 Flash", or the id itself.
 */
export function presetName(id) {
  return MODELS[id]?.name ?? id;
}

/**
 * @description The thinking parameters to send for a level: the thinking
 * switch, and the effort when it is on. Both models of today accept the
 * same values; an unknown model gets them too (a 400 makes the chat drop
 * them).
 * @param {string} level - `none`, `low`, `high` or `max`.
 * @returns {object} `{ thinking: { type } }`, plus `reasoning_effort` when on.
 */
export function thinkingFor(level) {
  if (!REASONING_LEVELS.includes(level) || level === 'none') {
    return { thinking: { type: 'disabled' } };
  }
  return { thinking: { type: 'enabled' }, reasoning_effort: level };
}

/**
 * @description The `max_tokens` to send: the configuration, raised to what
 * the caller asks, bounded by the model.
 * @param {string|null} model - The model id.
 * @param {number} configured - The `max_tokens` of the configuration.
 * @param {number} [asked] - The `max_tokens` of the core request.
 * @returns {number} Tokens.
 */
export function outputBudget(model, configured, asked = 0) {
  const wanted = Math.min(MAX_TOKENS_MAX, Math.max(configured, Number(asked) || 0));
  return Math.min(wanted, MODELS[model]?.maxOutput ?? MAX_TOKENS_MAX);
}

/**
 * @description A select value kept when offered by that select, else the default.
 * @param {unknown} value - The value.
 * @param {Array<string>} offered - The values of the select.
 * @param {string} fallback - The default.
 * @returns {string} A model id or "custom".
 */
function pickModel(value, offered, fallback) {
  if (value === CUSTOM_MODEL || offered.includes(value)) {
    return value;
  }
  return fallback;
}

/**
 * @description A number within bounds.
 * @param {unknown} value - The value.
 * @param {number} min - The minimum.
 * @param {number} max - The maximum.
 * @param {object} options - `{ fallback, integer }`.
 * @returns {number} The number.
 */
function clampNumber(value, min, max, { fallback, integer = false }) {
  if (value === null || value === undefined || value === '') {
    return fallback;
  }
  const number = integer ? Math.round(Number(value)) : Number(value);
  if (!Number.isFinite(number)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, number));
}
