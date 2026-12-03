# Gladys DeepSeek

**English** · [Français](README.fr.md) · [Deutsch](README.de.md) · [Español](README.es.md)

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/William-De71/gladys-deepseek?sort=semver)](https://github.com/William-De71/gladys-deepseek/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-deepseek/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-deepseek/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![DeepSeek for Gladys Assistant](cover.jpg)

[Gladys Assistant](https://gladysassistant.com) external integration that runs the assistant of Gladys on **DeepSeek**: its own V4 models (V4.1 Flash, V4 Pro) through the official API, at a very low price, with a thinking mode for better scenes. Once selected in Settings → Artificial Intelligence, the model you chose answers the chat, controls your devices, creates scenes, answers the "ask the AI" scene action and writes the weekly digest — with your own DeepSeek key, with or without a Gladys Plus account.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

Not affiliated with DeepSeek. **Not tested with a real DeepSeek key yet**: the requests follow the official API reference of DeepSeek, and the tests run against a fake API (only the refusal of a wrong key was observed). Feedback welcome.

## Features

- **AI provider** (`type: "ai"`, Gladys 5.3+): every AI request of Gladys goes to DeepSeek — the chat with its tool calls, the intent router, the scene "ask the AI" action, the weekly digest.
- **Two models**: a chat model and a router model, among DeepSeek V4.1 Flash (default, reads the chat images), DeepSeek V4 Pro or any other model id of DeepSeek.
- **Thinking mode** of the chat model (off, low, high, maximum), with the reasoning of the earlier answers kept in memory and passed back as DeepSeek requires with tools; the router never thinks.
- **Balance and cost**: the balance of the prepaid account read from DeepSeek, the cost of each answer estimated from the published prices, cache hits and off-peak half price included.
- **Scene action "ask with web search"**: DeepSeek searches the web with its own search engine (free) and answers briefly; a **deep search** option thinks, searches several times and opens pages. The answer and the sources are outputs.
- **Scene action "read the balance"**, free.
- **Scene triggers**: the assistant fails (key refused, balance spent, service busy, model unavailable, API unreachable) and answers again, once per failure; **the balance is running low** below an amount of your choice.
- **Dashboard widget**: balance, estimated cost of the day and of the month, requests and errors of the day, tokens per day over 30 days, current price (peak or off-peak), last answer and last error.
- **Test the connection** button; the configuration screen shows whether DeepSeek accepts the key and whether the balance can still pay, without spending anything.
- English, French, German and Spanish.

## How it works

![Architecture: Gladys talks to the integration container, which talks to the DeepSeek API over HTTPS (illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[(Gladys)] -- "AI request (OpenAI format) over WebSocket" --> I[gladys-deepseek container]
  I -- "completion, scene events, widget" --> G
  I -- "HTTPS /chat/completions" --> D[DeepSeek api.deepseek.com]
  I -- "HTTPS /models, /user/balance (free)" --> D
  D -- "runs the model" --> M[V4.1 Flash, V4 Pro]
```

The whole agentic loop (prompts, tools, history, image resizing) stays in Gladys; the integration picks the model and prepares each request and its answer:

```mermaid
sequenceDiagram
  participant U as User
  participant G as Gladys
  participant I as Integration
  participant D as DeepSeek
  U->>G: "Turn on the living room"
  G->>I: router request (purpose intent-classification)
  I->>D: deepseek-flash, thinking disabled
  D-->>I: "devices"
  I-->>G: completion
  G->>I: chat request with the device tools, tool_choice required
  I->>D: deepseek-flash, thinking enabled, reasoning_effort low
  D-->>I: reasoning_content + tool call device_set_value
  I->>I: keeps the reasoning, by tool call id
  I-->>G: completion with tool_calls (no reasoning)
  G->>G: runs the tool, adds the result
  G->>I: chat request with the tool result
  I->>D: same history + the reasoning put back (context cache hit)
  D-->>I: "The living room is on." + usage
  I-->>G: completion
  G->>U: "The living room is on."
```

What the integration handles: tool calls and results always paired (the ids Gladys writes for calls without one, such as `unknown`, get stable ones; a lone call gets a placeholder result); the reasoning of every earlier answer put back on the history, as the thinking mode with tools requires — when one is not known (after a restart of the integration), the request is sent without thinking rather than refused; one more try without thinking or without `tool_choice` if DeepSeek refuses them; the generations that fail after the HTTP 200; the bounds Gladys puts on a completion. A 429, a 5xx or a network failure is retried while the time the core waits allows it (18 s for the router, 110 s for the chat).

### Transport

`transports: ["cloud"]`: everything goes to `api.deepseek.com` over HTTPS. **DeepSeek sees every chat message, the history, the tool definitions and results (the state of the devices the assistant reads) and the chat images**, and the answers drive your devices and scenes. DeepSeek is based in Hangzhou, China; its [privacy policy](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html) says the data is stored in the People's Republic of China and may be used to improve its models. Gladys never falls back to Gladys Plus when DeepSeek fails: the chat says what is wrong. `/data` only keeps the usage counters of the widget; the reasoning stays in memory.

## Models

| Choice              | Model id          | Use                                                 | Price (input / output, peak) |
| ------------------- | ----------------- | --------------------------------------------------- | ---------------------------- |
| DeepSeek V4.1 Flash | `deepseek-flash`  | Chat and router (default), reads images, web search | $0.30 / $1.20 per M tokens   |
| DeepSeek V4 Pro     | `deepseek-v4-pro` | The larger model, for complex scenes; no images     | $1.32 / $3.96 per M tokens   |
| Other model         | your id           | Any model of the DeepSeek docs (cost not estimated) | —                            |

Checked on 3 December 2026 ([Models & Pricing](https://api-docs.deepseek.com/quick_start/pricing)). Input already in the context cache costs fifty times less; outside 01:00–04:00 and 06:00–10:00 UTC on weekdays everything is half price. `deepseek-flash` follows the latest Flash version (V4.1-Flash-1017 today). Both models: 1M tokens of context, thinking efforts low, high and max.

## Scenes and widget

![The usage widget: balance, cost of the day and of the month, requests and errors of the day, tokens per day, models, current price, last request and last error (generated illustration, not a screenshot)](docs/assets/widgets.en.png)

- **Action "DeepSeek: ask with web search"**: fields `question` (scene variables allowed), `instructions` (optional), `deep` (deep search, off by default); outputs `answer` and `sources` (one per line, the cited pages first). Always `deepseek-flash` with the `deepseek_web_search` tool, thinking off (web search) or on (deep thinking search); today's date is given to the model. Searching is free; the pages read count as input tokens.
- **Action "DeepSeek: read the balance"**: outputs `balance` (number), `currency` (`USD` or `CNY`), `available` (boolean).
- **Trigger "DeepSeek: the assistant fails"**: variables `kind` (`auth`, `balance`, `rate_limit`, `model`, `unreachable`, `timeout`, `server`), `message`, `use`, `model`; filter by kind. A refused request (HTTP 400 or 422, content review, a model that cannot read an image) is about that request only and starts nothing.
- **Trigger "DeepSeek: the assistant answers again"**: variable `down_minutes`.
- **Trigger "DeepSeek: the balance is running low"**: variables `balance`, `currency`, `threshold`. Once below the alert amount of the configuration, again only after a top-up (and once more after a restart if still below).
- **Widget "DeepSeek usage"**: the balance is read from DeepSeek (every 30 minutes and after the requests); the costs are estimated by the integration from the `usage` of each answer, so requests made outside Gladys with the same account are not in them, and Chinese public holidays (off-peak) count at the peak price. The balance stays the reference.

Examples:

- _Every morning at 7:30_ → **ask with web search** "the three main news of the day in France, in three short sentences" → send `{{answer}}` by Telegram.
- _When the balance is running low_ → send a message to the administrator: "DeepSeek balance: {{triggerEvent.data.balance}} {{triggerEvent.data.currency}}".
- _Every Monday at 9:00_ → **read the balance** → send it by e-mail.

## Requirements

- Gladys Assistant **5.3.0** or later (AI providers); older instances cannot install the integration.
- A DeepSeek platform account, an API key from [platform.deepseek.com/api_keys](https://platform.deepseek.com/api_keys) and a topped-up balance ([top up](https://platform.deepseek.com/top_up)). DeepSeek is prepaid: the assistant stops (HTTP 402) when the balance is spent. A household spends a fraction of a cent to a few cents a day.

## Installation

- **From the store**: Integrations → DeepSeek → Install.
- **From the repository URL**: Integrations → external integration → `https://github.com/William-De71/gladys-deepseek`.
- **Developer mode**: run `npm start` with the variables given by Gladys (see Development).

## Configuration

| Field or button       | Default             | Meaning                                                                    |
| --------------------- | ------------------- | -------------------------------------------------------------------------- |
| DeepSeek API key      | —                   | Required, a secret: never shown again, never logged                        |
| Chat model            | DeepSeek V4.1 Flash | Chat, scene creation, weekly digest                                        |
| Router model          | DeepSeek V4.1 Flash | Sorts every message before the answer, without thinking, within 20 s       |
| Other model id        | —                   | Used when a model is set to "Other model"                                  |
| Reasoning             | low                 | Thinking of the chat model: off, low, high, maximum                        |
| Maximum answer length | 8192 tokens         | Reasoning included                                                         |
| Low balance alert     | 1                   | The "balance is running low" trigger, in the account currency; 0 turns off |
| Test the connection   | —                   | One short answer from each model with its time, then the balance           |

## Usage

1. In Gladys (Integrations → DeepSeek → Configuration): paste the API key, choose the models; press **Test the connection**.
2. Settings → **Artificial Intelligence**: choose **DeepSeek** as the provider.
3. Talk to Gladys in the chat; add the widget to a dashboard; use the triggers and the scene actions in your scenes.

## Development

```bash
npm install
npm test                       # node --test, a fake DeepSeek API on 127.0.0.1, never the network
npm run lint                   # ESLint
npm run format:check           # Prettier
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg from docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
```

Locally, the SDK reads `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` and `GLADYS_INTEGRATION_SELECTOR` (given by Gladys in developer mode), and the integration reads `TZ`. `DEBUG=gladys-integration-sdk` shows the SDK logs.

The tests cover the HTTP client (errors, balance, keep-alive lines, failed generations, retries, deadlines), the model list, the prices (peak hours, cache hits), the reasoning store, the conversion both ways (`validateAiCompletion` of the SDK, pairing), the chat handler (models per purpose, thinking, reasoning passed back, fallbacks), the web search, the balance trigger, the usage counters, the widget (`validateWidgetContent`), the manifest, the four languages, the release script, and the whole integration against the fake Gladys of the SDK. `test/structure.test.js` freezes every key users store.

## Release process

![Release pipeline (illustration)](docs/assets/release-pipeline.svg)

Every merge on `main` runs the CI, then computes the version from the [Conventional Commits](https://www.conventionalcommits.org/) since the last tag: `feat` → minor, `fix` / `perf` → patch, `!` or `BREAKING CHANGE` → major (a minor below 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` alone publish nothing. The changelog section is generated, the tag pushed, the multi-architecture image built, then `main` receives the release commit, the GitHub Release is created and a last job checks the public image, the store validator and the topic.

- The pull request title becomes the squash commit, then the changelog line: write it in English, for the user (`pr-title.yml` checks it). Never edit `CHANGELOG.md` by hand.
- 1.0.0 is a decision: Actions → Release → Run workflow with `release-as: 1.0.0`. `dry-run` shows the version and the notes without publishing.
- **Protected branch**: rulesets require a pull request on `main` and lock the `v*` tags; only the maintainer and deploy keys get through. The release pushes with the deploy key of the `release` environment (secret `RELEASE_DEPLOY_KEY`, `main` only): a run from another branch never gets it. `build.yml` and `github-release.yml` do not start on a tag: the release calls them, or run them by hand (Actions → Run workflow, with `version` for the image) to finish a release.
- After the first release, make the `ghcr.io` package public (Package settings → Change visibility), or Gladys cannot pull it.

## Troubleshooting

See [docs/en.md](docs/en.md#troubleshooting). Report issues with the versions of Gladys and of the integration, the models chosen, the reasoning level and the message of **Test the connection**. Never paste your API key.

## Contributing

Issues and pull requests are welcome, especially from people with a DeepSeek key: a failing request (without the key) helps a lot. Run `npm run format:check && npm run lint && npm test` before opening a pull request, and keep every stored key unchanged (see [CLAUDE.md](CLAUDE.md)).

## Security

See [SECURITY.md](SECURITY.md): report vulnerabilities privately. The API key is a `secret` field: never logged, never written to `/data`, sent only to `api.deepseek.com` over HTTPS.

## Screenshots to come

The images above are illustrations, not screenshots. Real screenshots will go in `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png` (the configuration with its status), `ai-settings.png` (DeepSeek chosen in Settings → Artificial Intelligence), `chat.png` (a chat that switches a device on), `scene-web-search.png` (the web search action in a scene).

## License

[Apache License 2.0](LICENSE) — see also [NOTICE](NOTICE). DeepSeek is a trademark of Hangzhou DeepSeek Artificial Intelligence Co., Ltd. This project is not affiliated with, endorsed or sponsored by DeepSeek. Thanks to the Gladys documentation and SDK, and to the DeepSeek documentation.
