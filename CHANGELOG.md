# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions
follow [Semantic Versioning](https://semver.org/). This file is generated at
each release from the Conventional Commits: do not edit it by hand.

## [0.1.0] - 2026-12-03

### Added

- **ai:** the Gladys AI provider on DeepSeek, with the administrator's own API key: the chat and its tool calls, the intent router, the scene "ask the AI" action and the weekly digest
- **models:** a chat model and a router model among DeepSeek V4.1 Flash (reads images), DeepSeek V4 Pro or any other DeepSeek model id; thinking mode of the chat model (off, low, high, maximum), the router never thinks
- **reasoning:** the reasoning of earlier answers kept in memory and passed back as the thinking mode with tools requires; a conversation whose reasoning is unknown (after a restart) goes on without thinking instead of failing
- **balance:** the balance of the prepaid account read from DeepSeek; estimated cost of every answer from the published prices, context cache hits and off-peak half price included
- **scenes:** "ask with web search" action (DeepSeek web search, optional deep search, answer and sources as outputs); "read the balance" action; triggers when the assistant fails (key refused, balance spent, service busy, model unavailable, API unreachable), when it answers again and when the balance runs low
- **widgets:** balance, estimated cost of the day and of the month, requests and errors of the day, tokens per day over 30 days, current price (peak or off-peak), last answer and last error
- **configuration:** "Test the connection" button with the balance; connection status checked without spending anything
- **i18n:** English, French, German and Spanish for the manifest, the runtime texts, the documentation and the README

[0.1.0]: https://github.com/William-De71/gladys-deepseek/releases/tag/v0.1.0
