// -----------------------------------------------------------------------------
// The AI provider: one OpenAI chat completion in, one out, answered by
// DeepSeek.
//
// The whole agentic loop (prompts, tools, history) stays in the Gladys core:
// this handler picks the model, prepares the request (convert.js), calls
// /chat/completions and bounds the answer. It runs no tool.
//
// What each `purpose` gets:
//   - `intent-classification` (the router, before every chat turn): the
//     router model without thinking, under 18 s (the core waits 20 s);
//   - `chat`, `weekly-digest` and anything else: the chat model at the
//     reasoning level of the configuration, under 110 s (the core waits 120 s).
//
// Thinking with tools: every earlier answer of the history must come back
// with its `reasoning_content` (reasoning.js keeps them). When one is not
// known, the request is sent without thinking rather than refused. A 400 that
// still names the reasoning or the thinking gets the same treatment, once.
// -----------------------------------------------------------------------------

import { AI_CHAT_PURPOSES, createLogger } from '@gladysassistant/integration-sdk';
import { MODELS, outputBudget, resolveModel, thinkingFor } from './config.js';
import {
  hasImages,
  toDeepSeekMessages,
  toDeepSeekToolChoice,
  toDeepSeekTools,
  toOpenAiCompletion,
  withReasoning,
} from './convert.js';
import { DeepSeekError, ERROR_KINDS } from './deepseek-api.js';
import { costOf } from './pricing.js';

const logger = createLogger({ name: 'chat' });

export const CHAT_TIMEOUT_MS = 110_000;
export const ROUTER_TIMEOUT_MS = 18_000;

/**
 * @description The use counted for a purpose.
 * @param {string} purpose - The `purpose` of the request.
 * @returns {string} `router`, `digest` or `chat`.
 */
export function useOf(purpose) {
  if (purpose === AI_CHAT_PURPOSES.INTENT_CLASSIFICATION) {
    return 'router';
  }
  if (purpose === AI_CHAT_PURPOSES.WEEKLY_DIGEST) {
    return 'digest';
  }
  return 'chat';
}

/**
 * @description Whether a body asks for thinking.
 * @param {object} body - A request body.
 * @returns {boolean} True when the thinking mode is on.
 */
export function thinks(body) {
  return body?.thinking?.type === 'enabled';
}

/**
 * @description The same body without thinking (and without the reasoning
 * of the history, which DeepSeek no longer needs).
 * @param {object} body - A request body.
 * @returns {object} The body.
 */
export function withoutThinking(body) {
  const { reasoning_effort: _effort, ...rest } = body;
  return {
    ...rest,
    thinking: { type: 'disabled' },
    messages: body.messages.map(({ reasoning_content: _reasoning, ...message }) => message),
  };
}

/**
 * @description Build the DeepSeek request of a core request.
 * @param {object} request - `{ messages, tools?, tool_choice?, max_tokens?, purpose }`.
 * @param {object} config - The normalized config.
 * @param {object} [options] - Options.
 * @param {(message: object) => string|undefined} [options.recall] - The
 * reasoning of an earlier answer (reasoning.js).
 * @returns {{ body: object, missing: number }} The body, and how many earlier
 * answers had no known reasoning (then the body does not think).
 */
export function buildBody(request, config, { recall = () => undefined } = {}) {
  const router = request?.purpose === AI_CHAT_PURPOSES.INTENT_CLASSIFICATION;
  const model = resolveModel(config, router ? 'fast_model' : 'model');
  if (!model) {
    throw new DeepSeekError(
      ERROR_KINDS.MODEL,
      'The configuration chooses another model but its id is empty',
    );
  }
  if (MODELS[model]?.images === false && hasImages(request?.messages)) {
    throw new DeepSeekError(
      ERROR_KINDS.REQUEST,
      `${MODELS[model].name} cannot read images: choose DeepSeek V4.1 Flash as the chat model`,
    );
  }
  let body = {
    model,
    messages: toDeepSeekMessages(request?.messages),
    // The caller's `max_tokens` is sized for an answer without reasoning.
    max_tokens: outputBudget(model, config.max_tokens, request?.max_tokens),
    ...thinkingFor(router ? 'none' : config.reasoning),
  };
  const tools = toDeepSeekTools(request?.tools);
  let missing = 0;
  if (tools.length > 0) {
    body.tools = tools;
    const choice = toDeepSeekToolChoice(request?.tool_choice);
    if (choice !== undefined) {
      body.tool_choice = choice;
    }
    if (thinks(body)) {
      const restored = withReasoning(body.messages, recall);
      missing = restored.missing;
      body = missing > 0 ? withoutThinking(body) : { ...body, messages: restored.messages };
    }
  }
  return { body, missing };
}

/**
 * @description Whether a refusal is about the thinking mode or the reasoning
 * passed back.
 * @param {unknown} err - The error.
 * @returns {boolean} True for a 400 / 422 that names them.
 */
function refusedThinking(err) {
  return (
    err instanceof DeepSeekError &&
    (err.status === 400 || err.status === 422) &&
    /reasoning|thinking|effort/i.test(err.message)
  );
}

/**
 * @description Whether a refusal is about `tool_choice`.
 * @param {unknown} err - The error.
 * @returns {boolean} True for a 400 / 422 that names it.
 */
function refusedToolChoice(err) {
  return (
    err instanceof DeepSeekError &&
    (err.status === 400 || err.status === 422) &&
    /tool_choice/i.test(err.message)
  );
}

/**
 * @description Create the `onAiChat` handler.
 * @param {object} options - Options.
 * @param {object} options.client - The DeepSeek client.
 * @param {() => object} options.getConfig - The normalized config.
 * @param {object} [options.catalog] - The model catalog.
 * @param {object} [options.reasoning] - The reasoning store (reasoning.js).
 * @param {object} [options.usage] - The usage store (usage.js).
 * @param {(err: DeepSeekError, context: object) => void} [options.onFailure] - Failure hook.
 * @param {() => void} [options.onSuccess] - Success hook.
 * @param {() => number} [options.now] - Clock.
 * @returns {(request: object) => Promise<object>} The handler.
 */
export function createChatHandler({
  client,
  getConfig,
  catalog,
  reasoning,
  usage,
  onFailure = () => {},
  onSuccess = () => {},
  now = Date.now,
}) {
  const name = (id) => catalog?.name(id) ?? id;

  return async function onAiChat(request) {
    const config = getConfig();
    const use = useOf(request?.purpose);
    const router = use === 'router';
    const timeoutMs = router ? ROUTER_TIMEOUT_MS : CHAT_TIMEOUT_MS;
    const started = now();
    const left = () => timeoutMs - (now() - started);
    let body;
    try {
      const built = buildBody(request, config, { recall: (m) => reasoning?.recall(m) });
      body = built.body;
      if (built.missing > 0) {
        logger.info(
          `${built.missing} earlier answer(s) without known reasoning (restart, other provider): answered without thinking`,
        );
      }
      let response;
      for (;;) {
        try {
          response = await client.chat(body, { timeoutMs: Math.max(1000, left()) });
          break;
        } catch (err) {
          if (thinks(body) && refusedThinking(err)) {
            logger.warn(
              `${body.model} refused the thinking request (${err.message}): sent again without it`,
            );
            body = withoutThinking(body);
            continue;
          }
          if (body.tool_choice !== undefined && refusedToolChoice(err)) {
            logger.warn(
              `${body.model} refused tool_choice ${JSON.stringify(body.tool_choice)}: sent again without it`,
            );
            const { tool_choice: _choice, ...rest } = body;
            body = rest;
            continue;
          }
          throw err;
        }
      }
      const completion = toOpenAiCompletion(response);
      const message = completion.choices[0].message;
      const finish = completion.choices[0].finish_reason;
      const ms = now() - started;
      if (finish === 'insufficient_system_resource' || finish === 'aborted') {
        throw new DeepSeekError(
          ERROR_KINDS.SERVER,
          `DeepSeek interrupted the answer (${finish}): try again in a moment`,
        );
      }
      if (!message.content && !message.tool_calls) {
        if (finish === 'length') {
          throw new DeepSeekError(
            ERROR_KINDS.REQUEST,
            `The answer was cut at max_tokens (${body.max_tokens}) before any text: raise it in the configuration`,
          );
        }
        if (finish === 'content_filter') {
          throw new DeepSeekError(
            ERROR_KINDS.REQUEST,
            'The content review of DeepSeek refused the answer',
          );
        }
      }
      if (finish === 'length') {
        logger.warn(
          `The answer hit max_tokens (${body.max_tokens}): raise it in the configuration`,
        );
      }
      reasoning?.remember(
        message,
        thinks(body) ? response?.choices?.[0]?.message?.reasoning_content : '',
      );
      const tokens = response?.usage ?? {};
      const cached = Number(tokens.prompt_cache_hit_tokens) || 0;
      const cost = costOf(body.model, tokens, started);
      logger.info(
        `${request?.purpose ?? 'chat'}: ${name(body.model)} answered in ${(ms / 1000).toFixed(1)} s` +
          `${thinks(body) ? ` (thinking ${body.reasoning_effort})` : ''}` +
          ` (${tokens.prompt_tokens ?? '?'} in${cached ? `, ${cached} cached` : ''}, ${tokens.completion_tokens ?? '?'} out` +
          `${message.tool_calls ? `, ${message.tool_calls.length} tool call(s)` : ''}` +
          `${cost !== null ? `, ~$${cost.toFixed(5)}` : ''})`,
      );
      usage?.recordSuccess({ use, model: body.model, usage: response?.usage, ms, cost });
      onSuccess();
      return completion;
    } catch (err) {
      const error =
        err instanceof DeepSeekError
          ? err
          : new DeepSeekError(ERROR_KINDS.SERVER, err?.message ?? String(err));
      logger.warn(`${request?.purpose ?? 'chat'} failed (${error.kind}): ${error.message}`);
      usage?.recordError({ use, model: body?.model, kind: error.kind, message: error.message });
      onFailure(error, { use, model: body?.model });
      throw error;
    }
  };
}
