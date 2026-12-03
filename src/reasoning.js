// -----------------------------------------------------------------------------
// The reasoning of earlier answers, kept in memory.
//
// In thinking mode, a request that carries `tools` must pass back the
// `reasoning_content` of EVERY earlier assistant message, else DeepSeek
// answers 400 (docs: thinking_mode, "Tool Calls"). The Gladys core keeps only
// the text and the tool calls of an answer in its history: the reasoning is
// kept here, by answer, and put back when the answer comes back in a history.
//
// An answer is known by the ids of its tool calls (DeepSeek ids such as
// `call_00_kw66…`, passed to the core as they are), or by a hash of its text
// when it called no tool. An answer given without thinking is kept with an
// empty reasoning, so that a later request may still think.
//
// When a history holds an answer not known here (the integration restarted,
// the core rewrote it, another provider gave it), the request is sent without
// thinking (chat.js): DeepSeek needs no reasoning then.
//
// Bounded: 1,000 answers, 24 hours, 4 M characters in all. Memory only: the
// reasoning is not written to /data.
// -----------------------------------------------------------------------------

import { createHash } from 'node:crypto';

const MAX_ENTRIES = 1000;
const MAX_AGE_MS = 24 * 3600_000;
const MAX_CHARS = 4_000_000;

/**
 * @description The key of an assistant message.
 * @param {object} message - `{ content, tool_calls }`.
 * @returns {string|null} The key, null for an empty message.
 */
export function keyOf(message) {
  const calls = Array.isArray(message?.tool_calls) ? message.tool_calls : [];
  const ids = calls.map((call) => call?.id).filter((id) => typeof id === 'string' && id);
  if (ids.length > 0) {
    return `calls:${ids.join(',')}`;
  }
  const text = typeof message?.content === 'string' ? message.content.trim() : '';
  if (!text) {
    return null;
  }
  return `text:${createHash('sha256').update(text).digest('hex').slice(0, 32)}`;
}

/**
 * @description Build the store.
 * @param {object} [options] - Options.
 * @param {() => number} [options.now] - Clock.
 * @returns {{ remember: Function, recall: Function, size: Function, clear: Function }} The store.
 */
export function createReasoningStore({ now = Date.now } = {}) {
  // Insertion order = age order: the first entries go first.
  const entries = new Map();
  let chars = 0;

  const drop = (key) => {
    const entry = entries.get(key);
    if (entry) {
      chars -= entry.reasoning.length;
      entries.delete(key);
    }
  };

  const prune = () => {
    const limit = now() - MAX_AGE_MS;
    for (const [key, entry] of entries) {
      if (entries.size <= MAX_ENTRIES && chars <= MAX_CHARS && entry.at >= limit) {
        break;
      }
      drop(key);
    }
  };

  return {
    /**
     * @description Keep the reasoning of an answer.
     * @param {object} message - The answer as the core receives it.
     * @param {unknown} reasoning - Its `reasoning_content` (absent: '').
     */
    remember(message, reasoning) {
      const key = keyOf(message);
      if (!key) {
        return;
      }
      const text = typeof reasoning === 'string' ? reasoning : '';
      drop(key);
      entries.set(key, { reasoning: text, at: now() });
      chars += text.length;
      prune();
    },

    /**
     * @description The reasoning of an answer.
     * @param {object} message - The assistant message of a history.
     * @returns {string|undefined} The reasoning ('' when given without
     * thinking), undefined when not known.
     */
    recall(message) {
      const key = keyOf(message);
      const entry = key ? entries.get(key) : undefined;
      if (!entry || entry.at < now() - MAX_AGE_MS) {
        return undefined;
      }
      return entry.reasoning;
    },

    /** @returns {number} The answers kept. */
    size() {
      return entries.size;
    },

    /** @description Forget everything (the API key changed). */
    clear() {
      entries.clear();
      chars = 0;
    },
  };
}
