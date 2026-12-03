// -----------------------------------------------------------------------------
// Connection status and the "Test the connection" action.
//
// The status shown in the Configuration screen says whether DeepSeek can
// answer: a key is there, DeepSeek accepts it (GET /models, which spends
// nothing) and the balance is not spent (GET /user/balance, free too). Only
// the test action spends a few tokens, on purpose, to show a real answer and
// its time.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { MODELS, resolveModel } from './config.js';
import { DeepSeekError, ERROR_KINDS } from './deepseek-api.js';
import { all, formatMoney, t } from './i18n.js';

const logger = createLogger({ name: 'connection' });

const TEST_TIMEOUT_MS = 25_000;
const ROLES = [
  ['chat', 'model'],
  ['router', 'fast_model'],
];

/**
 * @description The localized reason of a failure.
 * @param {unknown} err - The error.
 * @param {string} [name] - The display name of the model concerned.
 * @returns {object} `{ en, fr, de, es }`.
 */
export function failureMessage(err, name) {
  const kind = err instanceof DeepSeekError ? err.kind : ERROR_KINDS.SERVER;
  switch (kind) {
    case ERROR_KINDS.AUTH:
      return all('statusBadKey');
    case ERROR_KINDS.BALANCE:
      return all('statusNoBalance');
    case ERROR_KINDS.MODEL:
      return all('statusNoModel', { model: name ?? '?' });
    case ERROR_KINDS.RATE_LIMIT:
      return all('statusRateLimited');
    case ERROR_KINDS.UNREACHABLE:
    case ERROR_KINDS.TIMEOUT:
      return all('statusUnreachable');
    default:
      return all('statusApiError', { detail: err?.message ?? String(err) });
  }
}

/**
 * @description Check the configuration against DeepSeek, without generating
 * text.
 * @param {object} client - The DeepSeek client.
 * @param {object} catalog - The model catalog.
 * @param {object} config - The normalized config.
 * @param {object} [balance] - The balance monitor (balance.js).
 * @returns {Promise<{ ok: boolean, message?: object, warnings: Array<object> }>} The result.
 */
export async function checkConnection(client, catalog, config, balance) {
  if (!config.api_key) {
    return { ok: false, message: all('statusNoKey'), warnings: [] };
  }
  const warnings = [];
  for (const [, field] of ROLES) {
    if (!resolveModel(config, field)) {
      return { ok: false, message: all('statusNoCustom'), warnings };
    }
  }
  try {
    catalog.accept(await client.models());
  } catch (err) {
    logger.warn(`Key check failed: ${err?.message ?? err}`);
    return { ok: false, message: failureMessage(err), warnings };
  }
  for (const model of new Set(ROLES.map(([, field]) => resolveModel(config, field)))) {
    const entry = catalog.lookup(model);
    if (catalog.loaded() && !MODELS[model] && (!entry || !entry.active)) {
      // DeepSeek still routes some retired names: a warning, not a failure.
      warnings.push(all('statusUnlistedModel', { model }));
    }
  }
  const state = balance ? await balance.refresh({ force: true }).catch(() => null) : null;
  if (state && state.available === false) {
    return { ok: false, message: all('statusNoBalance'), warnings };
  }
  return { ok: true, warnings };
}

/**
 * @description The "Test the connection" action: one tiny real answer from
 * each model, then the balance.
 * @param {object} client - The DeepSeek client.
 * @param {object} catalog - The model catalog.
 * @param {object} config - The normalized config.
 * @param {object} [options] - `{ balance, now }`.
 * @returns {Promise<object>} The message shown under the button, `{ en, fr, de, es }`.
 */
export async function testConnection(client, catalog, config, { balance, now = Date.now } = {}) {
  if (!config.api_key) {
    return all('statusNoKey');
  }
  const lines = [];
  const tested = new Map();
  for (const [role, field] of ROLES) {
    const model = resolveModel(config, field);
    if (!model) {
      lines.push((language) => `${t(`role_${role}`, language)} — ${t('statusNoCustom', language)}`);
      continue;
    }
    if (tested.has(model)) {
      const same = tested.get(model);
      lines.push((language) => `${t(`role_${role}`, language)} — ${same(language)}`);
      continue;
    }
    const name = catalog.name(model);
    const started = now();
    let line;
    try {
      await client.chat(
        {
          model,
          max_tokens: 16,
          thinking: { type: 'disabled' },
          messages: [{ role: 'user', content: 'Reply with the single word OK.' }],
        },
        { timeoutMs: TEST_TIMEOUT_MS, retries: false },
      );
      const seconds = (now() - started) / 1000;
      line = (language) =>
        t('testAnswered', language, {
          model: name,
          seconds: seconds.toLocaleString(language, { maximumFractionDigits: 1 }),
        });
    } catch (err) {
      logger.warn(`Test of ${model} failed: ${err?.message ?? err}`);
      const reason = failureMessage(err, name);
      line = (language) => reason[language];
    }
    tested.set(model, line);
    lines.push((language) => `${t(`role_${role}`, language)} — ${line(language)}`);
  }
  const state = balance ? await balance.refresh({ force: true }).catch(() => null) : null;
  if (state && Number.isFinite(state.total)) {
    lines.push((language) =>
      t('testBalance', language, { amount: formatMoney(state.total, state.currency, language) }),
    );
  }
  return all((language) => lines.map((line) => line(language)).join('\n'));
}
