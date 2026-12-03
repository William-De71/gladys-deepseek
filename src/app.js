// -----------------------------------------------------------------------------
// SDK wiring: every handler of the integration, registered on the Gladys
// client given, before `connect()`. Kept out of index.js so the tests run it
// against the fake Gladys of the SDK (`createFakeGladys`) and a fake DeepSeek
// API.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { normalizeConfig, resolveModel } from './config.js';
import { createDeepSeekClient, DEFAULT_BASE_URL, ERROR_KINDS } from './deepseek-api.js';
import { createCatalog } from './catalog.js';
import { createChatHandler } from './chat.js';
import { createReasoningStore } from './reasoning.js';
import { createBalance } from './balance.js';
import { createWebSearchHandler } from './websearch.js';
import { createEvents } from './events.js';
import { createUsage, USAGE_FILE } from './usage.js';
import { buildUsageWidget, WIDGETS } from './widgets.js';
import { checkConnection, failureMessage, testConnection } from './connection.js';
import { all } from './i18n.js';
import { usableTimeZone } from './time.js';

const logger = createLogger({ name: 'app' });

/** Keys of the manifest `actions` and `scene_actions`: stored by users, forever. */
export const ACTIONS = { TEST_CONNECTION: 'test_connection' };
export const SCENE_ACTIONS = { WEB_SEARCH: 'web_search', GET_BALANCE: 'get_balance' };

/** A widget is nudged at most this often after requests (the core allows 1 / 10 s). */
const WIDGET_NUDGE_MS = 30_000;

/**
 * @description Register the handlers on a Gladys client, before `connect()`.
 * @param {object} gladys - A `GladysIntegration` (or the fake one of the SDK).
 * @param {object} [options] - Test seams.
 * @param {string} [options.baseUrl] - The DeepSeek API root.
 * @param {typeof fetch} [options.fetchImpl] - fetch.
 * @param {(ms: number) => Promise<void>} [options.sleep] - Retry waits.
 * @param {string} [options.usageFile] - The usage file.
 * @param {() => number} [options.now] - Clock.
 * @param {string} [options.timeZone] - The timezone of Gladys.
 * @returns {object} Handles for the tests.
 */
export function createApp(
  gladys,
  {
    baseUrl = DEFAULT_BASE_URL,
    fetchImpl = globalThis.fetch,
    sleep,
    usageFile = USAGE_FILE,
    now = Date.now,
    timeZone = usableTimeZone(),
  } = {},
) {
  let config = normalizeConfig();
  const getConfig = () => config;

  const client = createDeepSeekClient({
    getApiKey: () => config.api_key,
    baseUrl,
    fetchImpl,
    sleep,
    now,
  });
  const catalog = createCatalog({
    fetchModels: () => client.models(),
    now,
    onError: (err) => logger.warn(`Model catalog not read: ${err?.message ?? err}`),
  });

  const usage = createUsage({
    file: usageFile,
    now,
    timeZone: () => timeZone,
    onError: (err) => logger.warn(`Usage counters not saved: ${err?.message ?? err}`),
  });
  const publish = (key, data) => gladys.publishSceneEvent(key, data);
  const events = createEvents({ publish, now });
  const reasoning = createReasoningStore({ now });
  const balance = createBalance({ client, getConfig, publish, now });

  // --- Widget nudges ----------------------------------------------------------
  let lastNudge = 0;
  const nudgeWidget = () => {
    if (now() - lastNudge < WIDGET_NUDGE_MS) {
      return;
    }
    lastNudge = now();
    Promise.resolve()
      .then(() => gladys.requestWidgetRefresh(WIDGETS.USAGE))
      .catch(() => {});
  };

  // --- Status follows the requests ----------------------------------------------
  // A failing provider shows on the Configuration screen; the next answer
  // clears it. A refused request (400) says nothing about the provider.
  const setStatus = (ok, message) =>
    Promise.resolve()
      .then(() => gladys.setConnectionStatus(ok, ok ? undefined : message))
      .catch((err) => logger.warn(`Status not updated: ${err?.message ?? err}`));

  const onFailure = (error, context) => {
    const wasFailing = events.state();
    events.failure(error, context);
    if (error.kind !== ERROR_KINDS.REQUEST && events.state() !== wasFailing) {
      setStatus(false, failureMessage(error, catalog.name(context?.model)));
    }
    nudgeWidget();
  };
  const onSuccess = () => {
    if (events.state()) {
      setStatus(true);
    }
    events.success();
    // After the requests, the balance follows (at most every 5 minutes).
    balance.refresh().catch(() => {});
    nudgeWidget();
  };

  // --- AI provider: every AI request of the instance arrives here ----------------
  gladys.onAiChat(
    createChatHandler({
      client,
      getConfig,
      catalog,
      reasoning,
      usage,
      onFailure,
      onSuccess,
      now,
    }),
  );

  // --- Scene action: a question with web search -----------------------------------
  gladys.onSceneAction(
    SCENE_ACTIONS.WEB_SEARCH,
    createWebSearchHandler({ client, getConfig, usage, onFailure, onSuccess, now, timeZone }),
  );

  // --- Scene action: the balance of the account -----------------------------------
  gladys.onSceneAction(SCENE_ACTIONS.GET_BALANCE, async () => {
    const state = await balance.refresh({ force: true });
    if (!state) {
      throw new Error('No DeepSeek API key in the configuration');
    }
    return {
      balance: Number.isFinite(state.total) ? state.total : 0,
      currency: state.currency,
      available: state.available,
    };
  });

  // --- Configuration button: "Test the connection" ---------------------------------
  gladys.onAction(ACTIONS.TEST_CONNECTION, async () => {
    logger.info('Action test_connection');
    const result = await testConnection(client, catalog, config, { balance, now });
    const { warnings } = await checkConnection(client, catalog, config).catch(() => ({
      warnings: [],
    }));
    if (warnings.length === 0) {
      return result;
    }
    return all((language) =>
      [result[language], ...warnings.map((warning) => warning[language])].join('\n'),
    );
  });

  // --- Dashboard widget ------------------------------------------------------------
  gladys.onWidgetGet(WIDGETS.USAGE, async ({ language } = {}) =>
    buildUsageWidget({
      snapshot: usage.snapshot(),
      config,
      failing: events.state(),
      balance: balance.state(),
      modelName: (id) => catalog.name(id),
      language,
      now: now(),
      timeZone,
    }),
  );

  // --- Configuration ---------------------------------------------------------------
  async function applyConfig(raw) {
    const previousKey = config.api_key;
    config = normalizeConfig(raw);
    if (config.api_key !== previousKey) {
      // Another account: its balance and its conversations are not these.
      reasoning.clear();
      balance.reset();
    }
    const { ok, message, warnings } = await checkConnection(client, catalog, config, balance);
    logger.info(
      `Configuration: chat ${catalog.name(resolveModel(config, 'model') ?? '(custom, empty)')} ` +
        `(reasoning ${config.reasoning}), router ${catalog.name(resolveModel(config, 'fast_model') ?? '(custom, empty)')}, ` +
        `max_tokens ${config.max_tokens}, low balance ${config.low_balance || 'off'}, API key ${config.api_key ? 'set' : 'missing'}`,
    );
    for (const warning of warnings) {
      logger.warn(warning.en);
    }
    await setStatus(ok, message);
    nudgeWidget();
  }

  gladys.onConfigUpdated(async (raw) => {
    await applyConfig(raw);
  });

  // Each (re)connection re-reads the configuration, which may have changed
  // while the integration was away. The promise lets the tests wait for it.
  let startup = Promise.resolve();
  gladys.on('connected', () => {
    startup = (async () => {
      await usage.load();
      await applyConfig(await gladys.getConfig());
      balance.start();
    })().catch(async (err) => {
      logger.error('Post-connection initialization failed', err);
      await setStatus(false, all('statusInitFailed'));
    });
  });

  // --- Graceful shutdown -------------------------------------------------------------
  gladys.handleShutdown(async (signal) => {
    logger.info(`Received ${signal} -> graceful shutdown`);
    balance.stop();
    await usage.save().catch(() => {});
    usage.stop();
  });

  return {
    getConfig,
    usage,
    events,
    client,
    catalog,
    reasoning,
    balance,
    whenReady: () => startup,
  };
}
