// -----------------------------------------------------------------------------
// Scene action `web_search`: a question answered by DeepSeek with its own web
// search (`tools: [{ type: "deepseek_web_search" }]`, docs: web_tools). The
// chat of Gladys has no web access; this action gives a scene a fresh answer
// ("the news of the day", "is the A7 motorway blocked?") to send in a
// notification.
//
// Only `deepseek-flash` has the web tools, whatever the chat model. Two modes:
//   - web search (thinking off): the model searches when the question needs
//     it and answers with citations, in a few seconds;
//   - deep search (`deep`, thinking on): over several reasoning steps it
//     searches, opens pages and checks facts; slower, more tokens.
// Searching is free since 2026-11-18; the results read count as input tokens.
//
// The answer of the Chat Completions API carries no citation marks: the
// citations are in `message.annotations` (`url_citation`), the searches and
// their results in `message.server_tool_calls`. The sources come back as a
// separate output, the cited ones first.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { outputBudget } from './config.js';
import { textOf } from './convert.js';
import { DeepSeekError, ERROR_KINDS } from './deepseek-api.js';
import { costOf } from './pricing.js';
import { localParts } from './time.js';

const logger = createLogger({ name: 'web-search' });

export const WEB_SEARCH_TIMEOUT_MS = 105_000;
/** The only model with the web tools (docs: web_tools). */
export const SEARCH_MODEL = 'deepseek-flash';
const MAX_QUESTION = 1000;
const MAX_ANSWER = 10_000;
const MAX_SOURCES = 5;

const INSTRUCTIONS =
  'You answer for a home automation scene: the text may be read aloud or sent as a phone notification. ' +
  'Search the web when the question needs fresh facts. Answer in the language of the question, briefly ' +
  '(a few sentences), in plain text without Markdown, links, citation marks or source list.';

/**
 * @description The system message: the instructions, today's date (the
 * model does not know it) and the extra instructions of the scene.
 * @param {string} extra - The `instructions` field.
 * @param {number} instant - Now (ms).
 * @param {string} timeZone - The timezone of Gladys.
 * @returns {string} The message.
 */
export function systemMessage(extra, instant, timeZone) {
  const { date } = localParts(instant, timeZone);
  const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone }).format(
    new Date(instant),
  );
  const lines = [INSTRUCTIONS, `Today is ${weekday} ${date} (time zone ${timeZone}).`];
  if (extra) {
    lines.push(extra.slice(0, MAX_QUESTION));
  }
  return lines.join('\n');
}

/**
 * @description The answer and the sources of a completion: the cited pages
 * first (annotations), then the other results of the searches and the pages
 * opened, without duplicates.
 * @param {object} response - The chat completion.
 * @returns {{ answer: string, sources: Array<{ title: string, url: string }>,
 * searches: number }} What was found, and how many searches ran.
 */
export function readAnswer(response) {
  const message = response?.choices?.[0]?.message ?? {};
  const sources = [];
  const seen = new Set();
  const add = (title, url) => {
    if (typeof url !== 'string' || !/^https?:\/\//.test(url) || seen.has(url)) {
      return;
    }
    seen.add(url);
    const name = typeof title === 'string' && title !== url ? title.trim() : '';
    sources.push({ title: name, url });
  };
  const titles = new Map();
  let searches = 0;
  const calls = [];
  for (const step of Array.isArray(message.server_tool_calls) ? message.server_tool_calls : []) {
    for (const call of Array.isArray(step?.calls) ? step.calls : []) {
      calls.push(call);
      if (call?.action?.type === 'search' && call.status === 'completed') {
        searches += 1;
      }
      for (const source of Array.isArray(call?.sources) ? call.sources : []) {
        if (typeof source?.url === 'string' && source.title) {
          titles.set(source.url, source.title);
        }
      }
      if (typeof call?.page?.url === 'string' && call.page.title) {
        titles.set(call.page.url, call.page.title);
      }
    }
  }
  for (const note of Array.isArray(message.annotations) ? message.annotations : []) {
    const url = note?.url_citation?.url;
    add(titles.get(url) ?? note?.url_citation?.title, url);
  }
  for (const call of calls) {
    for (const source of Array.isArray(call?.sources) ? call.sources : []) {
      add(source?.title, source?.url);
    }
    add(call?.page?.title, call?.page?.url);
  }
  const answer = textOf(message.content)
    // "[1]" style markers, should a model write some anyway.
    .replace(/\s*\[\d+(?:,\s*\d+)*\]/g, '')
    .trim();
  return { answer, sources, searches };
}

/**
 * @description The sources as one text: "Title — https://…" per line.
 * @param {Array<{ title: string, url: string }>} sources - The sources.
 * @returns {string} The lines.
 */
export function formatSources(sources) {
  return sources
    .slice(0, MAX_SOURCES)
    .map(({ title, url }) => [title, url].filter(Boolean).join(' — '))
    .join('\n');
}

/**
 * @description Whether a scene field asks for the deep search.
 * @param {unknown} value - The `deep` field (a boolean, or a text from a variable).
 * @returns {boolean} True for the deep search.
 */
export function wantsDeep(value) {
  return value === true || value === 1 || /^(true|1|yes|oui|ja|s[ií])$/i.test(String(value ?? ''));
}

/**
 * @description Create the scene action handler.
 * @param {object} options - Options.
 * @param {object} options.client - The DeepSeek client.
 * @param {() => object} options.getConfig - The normalized config.
 * @param {object} [options.usage] - The usage store.
 * @param {(err: DeepSeekError, context: object) => void} [options.onFailure] - Failure hook.
 * @param {() => void} [options.onSuccess] - Success hook.
 * @param {() => number} [options.now] - Clock.
 * @param {string} [options.timeZone] - The timezone of Gladys.
 * @returns {(fields: object) => Promise<object>} The handler: `{ answer, sources }`.
 */
export function createWebSearchHandler({
  client,
  getConfig,
  usage,
  onFailure = () => {},
  onSuccess = () => {},
  now = Date.now,
  timeZone = 'UTC',
}) {
  return async function webSearch(fields = {}) {
    const question = String(fields.question ?? '').trim();
    if (!question) {
      throw new Error('The question is empty');
    }
    const config = getConfig();
    const model = SEARCH_MODEL;
    const deep = wantsDeep(fields.deep);
    const started = now();
    try {
      const body = {
        model,
        messages: [
          {
            role: 'system',
            content: systemMessage(String(fields.instructions ?? '').trim(), started, timeZone),
          },
          { role: 'user', content: question.slice(0, MAX_QUESTION) },
        ],
        tools: [{ type: 'deepseek_web_search' }],
        // Thinking off: web search; on: deep thinking search (docs: web_tools).
        thinking: { type: deep ? 'enabled' : 'disabled' },
        ...(deep ? { reasoning_effort: 'high' } : {}),
        max_tokens: outputBudget(model, config.max_tokens),
      };
      const response = await client.chat(body, { timeoutMs: WEB_SEARCH_TIMEOUT_MS });
      const finish = response?.choices?.[0]?.finish_reason;
      if (finish === 'content_filter') {
        throw new DeepSeekError(
          ERROR_KINDS.REQUEST,
          'The content review of DeepSeek refused the answer',
        );
      }
      const { answer, sources, searches } = readAnswer(response);
      if (!answer) {
        throw new DeepSeekError(ERROR_KINDS.SERVER, 'The model returned no text for this question');
      }
      const ms = now() - started;
      const cost = costOf(model, response?.usage, started);
      logger.info(
        `${deep ? 'deep search' : 'web search'}: answered in ${(ms / 1000).toFixed(1)} s, ` +
          `${searches} search(es), ${sources.length} source(s)`,
      );
      usage?.recordSuccess({ use: 'web', model, usage: response?.usage, ms, cost });
      onSuccess();
      return { answer: answer.slice(0, MAX_ANSWER), sources: formatSources(sources) };
    } catch (err) {
      const error =
        err instanceof DeepSeekError
          ? err
          : new DeepSeekError(ERROR_KINDS.SERVER, err?.message ?? String(err));
      logger.warn(`web search failed (${error.kind}): ${error.message}`);
      usage?.recordError({ use: 'web', model, kind: error.kind, message: error.message });
      onFailure(error, { use: 'web', model });
      throw error;
    }
  };
}
