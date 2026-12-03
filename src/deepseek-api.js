// -----------------------------------------------------------------------------
// Client of the DeepSeek API (https://api.deepseek.com, OpenAI compatible).
//
// Plain fetch, no SDK: three endpoints only —
//   - POST /chat/completions   the assistant and the web search action
//   - GET  /models             the models of the key (spends nothing: also
//                              the key check)
//   - GET  /user/balance       the balance of the account (spends nothing)
//
// Every call runs under a deadline. A 429 (concurrency), a 5xx (500 server
// error, 503 overloaded) or a network failure is retried while the deadline
// leaves room for it, honouring Retry-After; anything else fails at once with
// a DeepSeekError that says what went wrong without echoing the key.
//
// A generation that fails once started still answers HTTP 200, with a body
// `{ "error": {...}, "usage": {...} }` and no choices (docs: web_tools,
// "Generation Failures"): it is a server error, retried like a 500.
//
// While a request waits for the model, the API keeps the connection open with
// empty lines before the JSON (docs: rate_limit, "Keep-Alive"): JSON.parse
// skips them.
// -----------------------------------------------------------------------------

export const DEFAULT_BASE_URL = 'https://api.deepseek.com';

/** The error kinds, also the `kind` variable of the `error` scene trigger. */
export const ERROR_KINDS = {
  AUTH: 'auth',
  BALANCE: 'balance',
  MODEL: 'model',
  RATE_LIMIT: 'rate_limit',
  REQUEST: 'request',
  SERVER: 'server',
  UNREACHABLE: 'unreachable',
  TIMEOUT: 'timeout',
};

const RETRY_BASE_MS = 1000;
const RETRY_MAX_MS = 8000;
const MAX_ATTEMPTS = 3;

export class DeepSeekError extends Error {
  /**
   * @param {string} kind - One of ERROR_KINDS.
   * @param {string} message - What went wrong (never the key).
   * @param {object} [details] - `{ status, retryAfterMs, code }`.
   */
  constructor(kind, message, { status = null, retryAfterMs = null, code = null } = {}) {
    super(message);
    this.name = 'DeepSeekError';
    this.kind = kind;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    this.code = code;
  }
}

/**
 * @description The kind of a failure, from its HTTP status (docs: "Error
 * Codes"), the `code` of the error body and its message.
 * @param {number} status - The HTTP status.
 * @param {string|null} [code] - `error.code` (`authentication_error`…).
 * @param {string} [message] - `error.message`.
 * @returns {string} One of ERROR_KINDS.
 */
export function kindOf(status, code = null, message = '') {
  const text = String(message ?? '');
  if (status === 401 || code === 'authentication_error') {
    return ERROR_KINDS.AUTH;
  }
  if (status === 402 || /insufficient balance/i.test(text)) {
    return ERROR_KINDS.BALANCE;
  }
  if (
    status === 404 ||
    /model not exist|model.{0,20}(not found|does not exist|not available)/i.test(text)
  ) {
    return ERROR_KINDS.MODEL;
  }
  if (status === 429) {
    return ERROR_KINDS.RATE_LIMIT;
  }
  if (status === 408 || status === 504) {
    return ERROR_KINDS.TIMEOUT;
  }
  if (status >= 500) {
    return ERROR_KINDS.SERVER;
  }
  // 400 invalid format or content refused by the safety review, 422 invalid
  // parameters, 413: this request only.
  return ERROR_KINDS.REQUEST;
}

/**
 * @description Hide what looks like a key.
 * @param {string} text - A text.
 * @returns {string} The text, keys masked.
 */
export function maskKeys(text) {
  return String(text ?? '')
    .replace(/Bearer\s+\S+/gi, 'Bearer ***')
    .replace(/sk-[a-zA-Z0-9_-]{6,}/g, 'sk-***');
}

/**
 * @description The message of an error body, short and without secrets.
 * The request id DeepSeek appends is kept: support asks for it.
 * @param {unknown} body - The parsed body, or the raw text.
 * @returns {string} The message.
 */
export function errorMessageOf(body) {
  let message = '';
  if (typeof body === 'string') {
    message = body;
  } else if (body && typeof body === 'object') {
    const error = body.error && typeof body.error === 'object' ? body.error : body;
    const candidate = error.message ?? body.message ?? body.error;
    message = typeof candidate === 'string' ? candidate : JSON.stringify(candidate ?? '');
  }
  return maskKeys(message).replace(/\s+/g, ' ').trim().slice(0, 300);
}

/**
 * @description Milliseconds asked by a Retry-After header.
 * @param {string|null} value - The header.
 * @param {number} now - Now (ms).
 * @returns {number|null} Milliseconds, null when absent or unreadable.
 */
export function parseRetryAfter(value, now = Date.now()) {
  if (!value) {
    return null;
  }
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds * 1000;
  }
  const at = Date.parse(value);
  return Number.isFinite(at) ? Math.max(0, at - now) : null;
}

/**
 * @description The balance of the account, from GET /user/balance: the USD
 * entry when there is one (the cost estimates are in USD), else the first.
 * Amounts arrive as strings ("110.00").
 * @param {object} body - The answer.
 * @returns {{ available: boolean, currency: string, total: number|null,
 * granted: number|null, toppedUp: number|null }|null} The balance, null when unreadable.
 */
export function readBalance(body) {
  const infos = Array.isArray(body?.balance_infos) ? body.balance_infos : [];
  const info = infos.find((entry) => entry?.currency === 'USD') ?? infos[0];
  if (!info || typeof body?.is_available !== 'boolean') {
    return null;
  }
  const amount = (value) => {
    const number = Number(value);
    return value !== null && value !== '' && Number.isFinite(number) ? number : null;
  };
  return {
    available: body.is_available,
    currency: typeof info.currency === 'string' && info.currency ? info.currency : 'USD',
    total: amount(info.total_balance),
    granted: amount(info.granted_balance),
    toppedUp: amount(info.topped_up_balance),
  };
}

/**
 * @description Build a client.
 * @param {object} options - Options.
 * @param {() => string} options.getApiKey - The current API key.
 * @param {string} [options.baseUrl] - The API root (tests point it to a fake).
 * @param {typeof fetch} [options.fetchImpl] - fetch.
 * @param {(ms: number) => Promise<void>} [options.sleep] - Waiting (tests skip it).
 * @param {() => number} [options.now] - Clock.
 * @returns {object} `{ chat, models, balance }`.
 */
export function createDeepSeekClient({
  getApiKey,
  baseUrl = DEFAULT_BASE_URL,
  fetchImpl = globalThis.fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = Date.now,
}) {
  const root = baseUrl.replace(/\/+$/, '');

  /**
   * @description One HTTP call, retried on 429 / 5xx / network while the
   * deadline allows.
   * @param {string} method - GET or POST.
   * @param {string} path - Path under the API root.
   * @param {object} [options] - `{ body, timeoutMs, retries }`.
   * @returns {Promise<object>} The parsed JSON body.
   */
  async function request(method, path, { body, timeoutMs = 30_000, retries = true } = {}) {
    const apiKey = getApiKey();
    if (!apiKey) {
      throw new DeepSeekError(ERROR_KINDS.AUTH, 'No DeepSeek API key in the configuration');
    }
    const deadline = now() + timeoutMs;
    let lastError = null;
    for (let attempt = 1; attempt <= (retries ? MAX_ATTEMPTS : 1); attempt += 1) {
      const remaining = deadline - now();
      if (remaining <= 0) {
        break;
      }
      try {
        return await once(method, path, body, apiKey, remaining);
      } catch (err) {
        lastError = err;
        const retryable =
          err.kind === ERROR_KINDS.RATE_LIMIT ||
          err.kind === ERROR_KINDS.SERVER ||
          err.kind === ERROR_KINDS.UNREACHABLE;
        if (!retryable || !retries || attempt === MAX_ATTEMPTS) {
          throw err;
        }
        const wait = err.retryAfterMs ?? RETRY_BASE_MS * 2 ** (attempt - 1);
        // A long wait asked by DeepSeek, or no room left for the wait and a
        // useful answer: fail now, with the real reason, rather than later
        // with a timeout.
        if (wait > RETRY_MAX_MS || now() + wait + 1000 >= deadline) {
          throw err;
        }
        await sleep(wait);
      }
    }
    throw (
      lastError ??
      new DeepSeekError(ERROR_KINDS.TIMEOUT, `No answer within ${Math.round(timeoutMs / 1000)} s`)
    );
  }

  async function once(method, path, body, apiKey, timeoutMs) {
    let response;
    let text;
    try {
      response = await fetchImpl(`${root}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
      // The body is read under the same signal: the keep-alive lines come
      // before it, so the model may still be working here.
      text = await response.text();
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new DeepSeekError(
          ERROR_KINDS.TIMEOUT,
          `No answer within ${Math.round(timeoutMs / 1000)} s`,
        );
      }
      throw new DeepSeekError(
        ERROR_KINDS.UNREACHABLE,
        `Cannot reach the DeepSeek API (${err?.cause?.code ?? err?.message ?? 'network error'})`,
      );
    }
    let parsed;
    try {
      parsed = text.trim() ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    if (!response.ok) {
      const message = errorMessageOf(parsed ?? text) || response.statusText || 'error';
      const code = typeof parsed?.error?.code === 'string' ? parsed.error.code : null;
      throw new DeepSeekError(
        kindOf(response.status, code, message),
        `HTTP ${response.status}: ${message}`,
        {
          status: response.status,
          retryAfterMs: parseRetryAfter(response.headers.get('retry-after'), now()),
          code,
        },
      );
    }
    if (!parsed || typeof parsed !== 'object') {
      throw new DeepSeekError(
        ERROR_KINDS.SERVER,
        'The DeepSeek API answered something that is not JSON',
        { status: response.status },
      );
    }
    if (parsed.error && !Array.isArray(parsed.choices)) {
      // A generation interrupted after the 200 (inference timeout…).
      throw new DeepSeekError(
        ERROR_KINDS.SERVER,
        `The generation failed: ${errorMessageOf(parsed) || 'no detail'}`,
        { status: response.status },
      );
    }
    return parsed;
  }

  return {
    /**
     * @description POST /chat/completions.
     * @param {object} body - A chat completion request.
     * @param {object} [options] - `{ timeoutMs, retries }`.
     * @returns {Promise<object>} The completion.
     */
    chat(body, options) {
      return request('POST', '/chat/completions', { ...options, body });
    },
    /**
     * @description GET /models: the models the key can use (spends nothing,
     * proves the key is valid).
     * @param {object} [options] - `{ timeoutMs }`.
     * @returns {Promise<Array<object>>} The models.
     */
    async models(options) {
      const body = await request('GET', '/models', {
        timeoutMs: 15_000,
        retries: false,
        ...options,
      });
      return Array.isArray(body?.data) ? body.data : [];
    },
    /**
     * @description GET /user/balance (spends nothing).
     * @param {object} [options] - `{ timeoutMs }`.
     * @returns {Promise<object>} See readBalance().
     */
    async balance(options) {
      const body = await request('GET', '/user/balance', {
        timeoutMs: 15_000,
        retries: false,
        ...options,
      });
      const balance = readBalance(body);
      if (!balance) {
        throw new DeepSeekError(ERROR_KINDS.SERVER, 'The balance answer has no balance');
      }
      return balance;
    },
  };
}
