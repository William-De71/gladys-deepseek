// -----------------------------------------------------------------------------
// Entry point of the DeepSeek external integration.
//
// An AI provider (manifest `type: "ai"`): once an administrator selects it in
// Settings, Artificial Intelligence, every AI request of the Gladys instance —
// the chat and its tool calls, the intent router, the scene `ai.ask` action,
// the weekly digest — is answered by DeepSeek (V4.1 Flash, V4 Pro), with the
// administrator's own API key. On top of that:
//   - scene actions: a question answered with DeepSeek's web search; the
//     balance of the account;
//   - scene triggers: DeepSeek fails / answers again / the balance runs low;
//   - dashboard widget: balance, estimated cost, requests, tokens.
//
// This file only wires the SDK client: the handlers are in src/app.js.
//
// Environment variables provided by the Gladys supervisor:
//   GLADYS_HOST_API_URL / GLADYS_INTEGRATION_TOKEN / GLADYS_INTEGRATION_SELECTOR
//   TZ (the timezone of Gladys: the days of the usage counters)
// The SDK reads the first three: `new GladysIntegration()` is enough.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { createApp } from './src/app.js';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

const gladys = new GladysIntegration();
createApp(gladys);

// --- Startup -----------------------------------------------------------------------
logger.info(`Starting the DeepSeek integration ${version}...`);
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
