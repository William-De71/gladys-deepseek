# CLAUDE.md

Project rules for coding assistants (Claude Code reads this file) and for human
contributors.

## What this is

A Gladys Assistant **external integration** that makes **DeepSeek** (its own
V4 models: V4.1 Flash, V4 Pro) the AI provider of a Gladys instance: a
Node.js service (Node 22+, ESM, no build step) in its own sandboxed Docker
container, talking to Gladys through
[`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js)
and to the official DeepSeek API (`https://api.deepseek.com`, OpenAI
compatible Chat Completions) with the administrator's API key. Runtime
dependency: the SDK only (plain `fetch`, no DeepSeek client). `type: "ai"`,
Gladys 5.3.0+, `transports: ["cloud"]`, `categories: ["assistants"]`. Not
affiliated with DeepSeek. Base copied from gladys-groq (same Chat Completions
dialect).

The contract (SDK README, "AI providers"): one OpenAI-compatible chat
completion in (`messages`, `tools`, `tool_choice`, `max_tokens`, `purpose`,
`categories`, no `model`), one OpenAI-compatible completion out. The agentic
loop (prompts, tools, history) runs in the core; this integration only picks
the model and prepares the request. Why Chat Completions and not the
Responses API DeepSeek also offers: Responses is stateless there
(`previous_response_id`, `include`, `encrypted_content` not supported), so it
brings nothing, and the web tools work in both. **Never tested with a real
DeepSeek key**: request and response shapes follow the API reference
(api-docs.deepseek.com, `.md` pages, read on 2026-12-03); only the 401 of a
wrong key was captured from the real API.

## Commands

```bash
npm install
npm test                                  # node --test; a fake DeepSeek API on 127.0.0.1
node --test test/chat.test.js             # one file
UPDATE_BASELINE=1 npm test                # rewrite test/fixtures/manifest.baseline.json (on purpose only)
npm run lint                              # ESLint
npm run format:check                      # Prettier, as the CI runs it
npx github:GladysAssistant/integration-store . --skip-image-check   # store checks
scripts/build-cover.sh                    # cover.jpg from docs/assets/cover.svg
docs/illustrations/render.sh              # docs/assets/widgets.<lang>.png
node .github/scripts/release.mjs next     # the version the next release would get
```

## Architecture

```
index.js              SDK wiring only (new GladysIntegration + createApp)
src/app.js            every handler: onAiChat, web search and balance scene actions,
                      test button, widget, configuration, status following the requests
src/chat.js           the AI provider: model per purpose, thinking per purpose, the
                      reasoning of the history put back (or no thinking when unknown),
                      retry without thinking / tool_choice when refused, images only to
                      models that read them, cut / refused / interrupted answers, cost
src/convert.js        messages of the core -> DeepSeek: calls and results paired
                      (placeholder ids, lone calls, orphans, duplicates), images;
                      withReasoning(); the answer bounded, reasoning never to the core
src/reasoning.js      the reasoning_content of earlier answers, in memory, by tool call
                      ids or text hash (1,000 answers, 24 h, 4 M characters)
src/pricing.js        peak / off-peak hours (UTC), cost of an answer from its usage
src/balance.js        GET /user/balance: every 30 min and after requests (5 min apart),
                      low_balance trigger once per crossing
src/catalog.js        GET /models (12 h): which ids exist, their names
src/deepseek-api.js   fetch client: chat, models, balance; deadline, retries on 429 /
                      5xx / network / failed generation with Retry-After, keys masked
src/websearch.js      scene action: deepseek-flash with deepseek_web_search, thinking
                      off (web search) or on (deep search); sources from annotations
                      and server_tool_calls
src/events.js         triggers: error (once per failure kind), recovered
src/usage.js          /data/usage.json: requests, tokens, cache hits, cost (micro-USD)
                      per local day
src/widgets.js        the usage widget (balance, costs, price of the hour)
src/connection.js     status (GET /models + /user/balance, nothing spent) and the
                      test button
src/config.js         model presets with images / web tools / prices, custom id,
                      reasoning, max_tokens, low_balance; thinkingFor(), outputBudget()
src/i18n.js           runtime texts, en / fr / de / es; formatMoney()
src/time.js           local days and times (TZ of Gladys, Intl only)
test/helpers/fake-deepseek.js   the fake API (chat, models, balance, 401)
.github/scripts/release.mjs     version, changelog, bump (tested in test/)
```

## Rules

- **Every key users store is forever**: the keys of `config_schema` and the
  values of the `model` / `fast_model` / `reasoning` selects, `actions`, the
  widget, the triggers (fields, options, variables), the scene actions
  (fields, outputs). `test/structure.test.js` compares them to
  `test/fixtures/manifest.baseline.json`: never update it to make a test pass
  without a documented migration. A new scene action field is optional or has
  a default.
- **Model presets**: `deepseek-flash` is an alias DeepSeek moves to each new
  Flash version; `deepseek-v4-pro` names one model. When DeepSeek retires a
  preset, keep its value in the select only if DeepSeek still routes it;
  otherwise add the successor, move the default, and let `normalizeConfig`
  map the old stored value to the default (document it in the changelog).
  Update `MODELS[id].price` with the published prices; "Other model" has no
  cost estimate.
- **Thinking with tools**: a request with `tools` in thinking mode must carry
  the `reasoning_content` of every earlier assistant message, else 400
  (docs: thinking_mode). `reasoning.js` keeps them (answers given without
  thinking are kept with `''`). When one is unknown, the request goes without
  thinking (`withoutThinking`), never refused. The router never thinks. The
  reasoning never reaches the core and is never written to `/data`.
- **Deadlines of the core**: the ack is awaited 20 s for
  `intent-classification`, 120 s otherwise; the handler gives up at 18 s and
  110 s. Retries (429, 5xx, network, failed generation) only while the
  deadline leaves room; a Retry-After longer than 8 s fails at once.
- **Never fall back silently**: a failure throws (the core names it to the
  user); never answer from another provider or model, never return an empty
  turn.
- **Calls and results stay paired**: placeholder ids of the core (`unknown`,
  `tool_call_unknown`) get a stable made-up id, results take the open calls in
  order, a call left alone gets `MISSING_OUTPUT`, an orphan result is dropped.
- **The completion is bounded like the core does** (`validateAiCompletion`):
  `content` a string or null, at most 20 tool calls, names
  `^[a-zA-Z0-9_-]{1,64}$`, `arguments` a JSON string, ids at most 128
  characters.
- **Web search**: only `deepseek-flash` has the web tools; `tool_choice`
  must not name them (400). Thinking off = web search, on = deep thinking
  search. Search is free since 2026-11-18 (results count as input tokens).
- **Costs are estimates**: `pricing.js` applies the published prices and the
  off-peak half price; Chinese public holidays are not known (counted at peak
  price). The balance read from DeepSeek is the reference.
- **Scene events** once per transition: `error` when the failure kind changes,
  `recovered` at the first answer after, `low_balance` when the balance falls
  below the threshold (again only after it went back above). A refused
  request (`request` kind: HTTP 400, 422, content review, image to a text
  model) starts nothing and does not change the status.
- **The API key** is a `secret`: never logged, never in /data, never in an
  error message (`maskKeys` hides `sk-…` and `Bearer …`).
- **The container rootfs is read-only.** Write only under `/data` (usage
  counters, written at most every 10 s and at shutdown).
- **Four languages.** Every user-facing text (manifest, `src/i18n.js`,
  `docs/*.md`, README) exists in en, fr, de, es; `test/i18n.test.js` checks it.
  German says "du", Spanish "usted". Tile labels stay within about 13
  characters (the dashboard truncates them).
- **Widget images.** After any change to a widget content, run
  `docs/illustrations/render.sh` again and look at the four PNG files.
- **Logo**: the DeepSeek logo (official GitHub repository, MIT per Wikimedia
  Commons) names the service only; keep the "not affiliated" notices.
- **Privacy**: the docs say plainly that DeepSeek is based in China, stores
  the data in the People's Republic of China and may use it to improve its
  models (privacy policy of 2026-02-10). Keep it when editing them.
- **Versions belong to the Release workflow**: never edit `version` in
  `package.json`, the lockfile or the manifest, nor the `docker_image` tag.
  Below 1.0.0 until the maintainer runs Release with `release-as: 1.0.0`.
- **Changelog.** Ne jamais éditer CHANGELOG.md à la main, il est généré à la
  release. Écris le titre de PR comme la ligne que l'utilisateur lira.
- **Commits and PR titles** follow Conventional Commits, in English.
- **Forum drafts** (`.github/forum-*.md`) are never committed.
- **Style.** Prettier formats, ESLint catches mistakes. Comments explain why,
  in English. Tests never touch the network.

## Pitfalls

- A wrong or revoked key is a 401 `authentication_error` ("Authentication
  Fails, Your api key: ****xxxx is invalid", captured 2026-12-03); without a
  key, "Authentication Fails (governor)". `GET /models` and
  `GET /user/balance` prove the key without spending anything.
- 402 = balance spent (prepaid account). 429 = concurrency limit (2,500 for
  Flash, 500 for Pro per account), not a daily quota.
- A non-streaming request may receive empty lines (keep-alive) before the
  JSON; a generation that fails once started is an HTTP 200 with
  `{ "error", "usage" }` and no choices.
- `reasoning_effort` accepts none / low / high / max (medium and xhigh map to
  high); `thinking: { type }` takes precedence. Thinking ignores
  `temperature`.
- `max_tokens` counts the reasoning: a `length` answer may carry no text.
- `latest_reminder` (date, location, language) exists in Chat Completions but
  is not used: the integration knows neither the language nor the location of
  the user. The web search puts today's date in its system message instead.
- `AbortSignal.timeout` does not keep the process alive: a test that waits on
  it needs its own timer.
- `node --test` also runs `test/helpers/`: nothing starts on import.
- The validator of the Gladys core creates `gladys-development.duckdb` in the
  current folder: run it from elsewhere.
