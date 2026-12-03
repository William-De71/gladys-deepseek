// -----------------------------------------------------------------------------
// A fake DeepSeek API on 127.0.0.1, for the tests: real HTTP, no network.
//
// Every request is recorded (`requests`); the answer of each route comes from
// a queue of handlers (`reply(route, handler)`), or a default one. A handler
// returns `{ status, body, headers }`. The fixtures follow the API reference
// (api-docs.deepseek.com, `.md` pages, read on 2026-12-03); the 401 body was
// captured from the real API with a made-up key. The completions are not
// captured.
//
// `node --test` also runs this file: nothing starts on import.
// -----------------------------------------------------------------------------

import { createServer } from 'node:http';

export const API_KEY = 'sk-test0123456789abcdefABCDEF';

/**
 * @description A chat completion as DeepSeek returns it.
 * @param {object} [message] - The assistant message.
 * @param {object} [extra] - Other fields (finish_reason, usage, model).
 * @returns {object} The body.
 */
export function completion(message = { role: 'assistant', content: 'Bonjour !' }, extra = {}) {
  return {
    id: '071f229d-daa0-4557-a580-106a22e8df73',
    object: 'chat.completion',
    created: 1795000000,
    model: extra.model ?? 'deepseek-flash',
    system_fingerprint: 'e72d3c7f663d3e1383b00b3884cb4501',
    choices: [
      {
        index: 0,
        message: { role: 'assistant', ...message },
        logprobs: null,
        finish_reason: extra.finish_reason ?? 'stop',
      },
    ],
    usage: extra.usage ?? {
      prompt_tokens: 1800,
      completion_tokens: 60,
      total_tokens: 1860,
      prompt_tokens_details: { cached_tokens: 1536 },
      prompt_cache_hit_tokens: 1536,
      prompt_cache_miss_tokens: 264,
    },
  };
}

/**
 * @description A completion with the web search tool (docs: web_tools,
 * "Chat Completions API").
 * @returns {object} The body.
 */
export function webSearchCompletion() {
  return completion(
    {
      content: 'La grève SNCF est reconduite demain, avec un TGV sur deux.',
      annotations: [
        {
          type: 'url_citation',
          url_citation: {
            url: 'https://www.lemonde.fr/a',
            title: 'https://www.lemonde.fr/a',
            start_index: 0,
            end_index: 32,
          },
        },
      ],
      server_tool_calls: [
        {
          index: 0,
          calls: [
            {
              index: 0,
              id: 'srvtoolu_s_00_9c41',
              type: 'deepseek_web_search',
              kind: 'search',
              action: { type: 'search', queries: ['grève SNCF demain'] },
              status: 'completed',
              sources: [
                {
                  type: 'url',
                  url: 'https://www.francetvinfo.fr/b',
                  title: 'France Info',
                  snippet: '…',
                  site_name: 'France Info',
                },
                {
                  type: 'url',
                  url: 'https://www.lemonde.fr/a',
                  title: 'Le Monde',
                  snippet: '…',
                  site_name: 'Le Monde',
                },
              ],
            },
          ],
        },
      ],
    },
    {
      usage: {
        prompt_tokens: 5200,
        completion_tokens: 90,
        total_tokens: 5290,
        prompt_cache_hit_tokens: 0,
        prompt_cache_miss_tokens: 5200,
        server_tool_use: { tool_search: 1, tool_fetch: 0, tool_image_search: 0 },
      },
    },
  );
}

/** GET /models, the example of the API reference. */
export const MODELS = [
  {
    id: 'deepseek-flash',
    object: 'model',
    owned_by: 'deepseek',
    name: 'DeepSeek-V4.1-Flash',
    context_window: 1048576,
    max_output_tokens: 393216,
    input_modalities: ['text', 'image'],
    output_modalities: ['text'],
    effort: { supported_levels: ['low', 'high', 'max'], default_level: 'high' },
  },
  {
    id: 'deepseek-v4-pro',
    object: 'model',
    owned_by: 'deepseek',
    name: 'DeepSeek-V4-Pro',
    context_window: 1048576,
    max_output_tokens: 393216,
    input_modalities: ['text'],
    output_modalities: ['text'],
    effort: { supported_levels: ['low', 'high', 'max'], default_level: 'high' },
  },
];

/** GET /user/balance, the example of the API reference (in USD here). */
export const BALANCE = {
  is_available: true,
  balance_infos: [
    {
      currency: 'USD',
      total_balance: '4.87',
      granted_balance: '0.00',
      topped_up_balance: '4.87',
    },
  ],
};

/**
 * @description Start the fake API.
 * @returns {Promise<object>} `{ url, requests, reply, close }`.
 */
export async function startFakeDeepSeek() {
  const requests = [];
  const queues = new Map();
  const defaults = {
    'POST /chat/completions': () => ({ status: 200, body: completion() }),
    'GET /models': () => ({ status: 200, body: { object: 'list', data: MODELS } }),
    'GET /user/balance': () => ({ status: 200, body: BALANCE }),
  };

  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      const path = decodeURIComponent(req.url);
      const route = `${req.method} ${path.split('?')[0]}`;
      const request = {
        route,
        path,
        headers: req.headers,
        authorization: req.headers.authorization,
        body: raw ? JSON.parse(raw) : null,
      };
      requests.push(request);
      let answer;
      if (request.authorization !== `Bearer ${API_KEY}`) {
        // Captured from the real API on 2026-12-03 (request id shortened).
        answer = {
          status: 401,
          body: {
            error: {
              message:
                'Authentication Fails, Your api key: ****CDEF is invalid (request_id: 252968ba)',
              type: 'authentication_error',
              param: null,
              code: 'authentication_error',
            },
          },
        };
      } else {
        const queue = queues.get(route);
        const handler = queue?.length ? queue.shift() : defaults[route];
        answer = handler
          ? handler(request)
          : {
              status: 404,
              body: { error: { message: 'Not Found', type: 'invalid_request_error' } },
            };
      }
      res.writeHead(answer.status, {
        'Content-Type': 'application/json',
        ...(answer.headers ?? {}),
      });
      res.end(typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    /**
     * @description Queue the answer of the next request of a route.
     * @param {string} route - "POST /chat/completions", "GET /models", "GET /user/balance".
     * @param {Function|object} handler - `(request) => answer`, or the answer.
     */
    reply(route, handler) {
      if (!queues.has(route)) {
        queues.set(route, []);
      }
      queues.get(route).push(typeof handler === 'function' ? handler : () => handler);
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
