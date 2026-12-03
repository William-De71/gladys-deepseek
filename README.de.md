# Gladys DeepSeek

[English](README.md) · [Français](README.fr.md) · **Deutsch** · [Español](README.es.md)

[![Lizenz: Apache-2.0](https://img.shields.io/badge/Lizenz-Apache--2.0-blue.svg)](LICENSE)
[![Neueste Version](https://img.shields.io/github/v/release/William-De71/gladys-deepseek?sort=semver)](https://github.com/William-De71/gladys-deepseek/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-deepseek/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-deepseek/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![DeepSeek für Gladys Assistant](cover.jpg)

Externe Integration für [Gladys Assistant](https://gladysassistant.com), die den Assistenten von Gladys auf **DeepSeek** laufen lässt: dessen eigene V4-Modelle (V4.1 Flash, V4 Pro) über die offizielle API, zu einem sehr niedrigen Preis, mit einem Denkmodus für bessere Szenen. Sobald sie unter Einstellungen → Künstliche Intelligenz gewählt ist, beantwortet das gewählte Modell den Chat, steuert deine Geräte, erstellt Szenen, beantwortet die Szenenaktion „KI fragen“ und schreibt den Wochenrückblick — mit deinem eigenen DeepSeek-Schlüssel, mit oder ohne Gladys-Plus-Konto.

Benutzerdokumentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

Nicht mit DeepSeek verbunden. **Noch nicht mit einem echten DeepSeek-Schlüssel getestet**: Die Anfragen folgen der offiziellen API-Referenz von DeepSeek, und die Tests laufen gegen eine nachgebildete API (beobachtet wurde nur die Ablehnung eines falschen Schlüssels). Rückmeldungen sind willkommen.

## Funktionen

- **KI-Anbieter** (`type: "ai"`, Gladys 5.3+): Jede KI-Anfrage von Gladys geht an DeepSeek — der Chat mit seinen Werkzeugaufrufen, der Intent-Router, die Szenenaktion „KI fragen“, der Wochenrückblick.
- **Zwei Modelle**: ein Chat-Modell und ein Router-Modell, aus DeepSeek V4.1 Flash (Standard, liest die Bilder des Chats), DeepSeek V4 Pro oder jeder anderen Modell-ID von DeepSeek.
- **Denkmodus** des Chat-Modells (aus, niedrig, hoch, maximal); das Nachdenken früherer Antworten wird im Speicher gehalten und zurückgegeben, wie DeepSeek es mit Werkzeugen verlangt; der Router denkt nie nach.
- **Guthaben und Kosten**: das Guthaben des Prepaid-Kontos, bei DeepSeek gelesen, und die Kosten jeder Antwort, nach den veröffentlichten Preisen geschätzt, Cache-Treffer und halber Preis zur Nebenzeit eingeschlossen.
- **Szenenaktion „mit Websuche fragen“**: DeepSeek sucht mit seiner eigenen Suchmaschine im Web (kostenlos) und antwortet kurz; die Option **gründliche Suche** denkt nach, sucht mehrmals und öffnet Seiten. Antwort und Quellen sind Ausgaben.
- **Szenenaktion „Guthaben abrufen“**, kostenlos.
- **Szenenauslöser**: Der Assistent hat einen Fehler (Schlüssel abgelehnt, Guthaben aufgebraucht, Dienst ausgelastet, Modell nicht verfügbar, API nicht erreichbar) und antwortet wieder, einmal pro Ausfall; **das Guthaben wird knapp** unter einem Betrag deiner Wahl.
- **Dashboard-Widget**: Guthaben, geschätzte Kosten von Tag und Monat, Anfragen und Fehler des Tages, Tokens pro Tag über 30 Tage, aktueller Preis (Haupt- oder Nebenzeit), letzte Antwort und letzter Fehler.
- Schaltfläche **Verbindung testen**; der Konfigurationsbildschirm zeigt, ob DeepSeek den Schlüssel akzeptiert und ob das Guthaben noch reicht, ohne etwas auszugeben.
- Englisch, Französisch, Deutsch und Spanisch.

## Funktionsweise

![Architektur: Gladys spricht mit dem Container der Integration, der per HTTPS mit der DeepSeek-API spricht (Illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[(Gladys)] -- "KI-Anfrage (OpenAI-Format) per WebSocket" --> I[Container gladys-deepseek]
  I -- "Antwort, Szenenereignisse, Widget" --> G
  I -- "HTTPS /chat/completions" --> D[DeepSeek api.deepseek.com]
  I -- "HTTPS /models, /user/balance (kostenlos)" --> D
  D -- "führt das Modell aus" --> M[V4.1 Flash, V4 Pro]
```

Die ganze agentische Schleife (Prompts, Werkzeuge, Verlauf, Bildverkleinerung) bleibt in Gladys; die Integration wählt das Modell und bereitet jede Anfrage und ihre Antwort vor:

```mermaid
sequenceDiagram
  participant U as Benutzer
  participant G as Gladys
  participant I as Integration
  participant D as DeepSeek
  U->>G: „Schalte das Wohnzimmer ein“
  G->>I: Router-Anfrage (purpose intent-classification)
  I->>D: deepseek-flash, Denken aus
  D-->>I: „devices“
  I-->>G: Antwort
  G->>I: Chat-Anfrage mit den Gerätewerkzeugen, tool_choice required
  I->>D: deepseek-flash, Denken an, reasoning_effort low
  D-->>I: reasoning_content + Werkzeugaufruf device_set_value
  I->>I: behält das Nachdenken, nach ID des Werkzeugaufrufs
  I-->>G: Antwort mit tool_calls (ohne Nachdenken)
  G->>G: führt das Werkzeug aus, fügt das Ergebnis hinzu
  G->>I: Chat-Anfrage mit dem Werkzeugergebnis
  I->>D: gleicher Verlauf + das Nachdenken zurückgegeben (Kontext-Cache)
  D-->>I: „Das Wohnzimmer ist an.“ + usage
  I-->>G: Antwort
  G->>U: „Das Wohnzimmer ist an.“
```

Was die Integration übernimmt: Werkzeugaufrufe und Ergebnisse bleiben immer gepaart (die IDs, die Gladys für Aufrufe ohne ID schreibt, etwa `unknown`, erhalten stabile IDs; ein einzelner Aufruf erhält ein Platzhalter-Ergebnis); das Nachdenken jeder früheren Antwort wird in den Verlauf zurückgelegt, wie es der Denkmodus mit Werkzeugen verlangt — ist eines unbekannt (nach einem Neustart der Integration), geht die Anfrage ohne Nachdenken hinaus, statt abgelehnt zu werden; ein weiterer Versuch ohne Nachdenken oder ohne `tool_choice`, wenn DeepSeek sie ablehnt; Generierungen, die nach dem HTTP 200 scheitern; die Grenzen, die Gladys einer Antwort setzt. Ein 429, ein 5xx oder ein Netzwerkfehler wird erneut versucht, solange die Wartezeit des Kerns es zulässt (18 s für den Router, 110 s für den Chat).

### Transport

`transports: ["cloud"]`: Alles geht per HTTPS an `api.deepseek.com`. **DeepSeek sieht jede Chat-Nachricht, den Verlauf, die Definitionen und Ergebnisse der Werkzeuge (den Zustand der Geräte, die der Assistent liest) und die Bilder des Chats**, und die Antworten steuern deine Geräte und Szenen. DeepSeek hat seinen Sitz in Hangzhou, China; laut seiner [Datenschutzerklärung](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html) werden die Daten in der Volksrepublik China gespeichert und können zur Verbesserung seiner Modelle dienen. Gladys weicht nie auf Gladys Plus aus, wenn DeepSeek scheitert: Der Chat sagt, was nicht stimmt. `/data` hält nur die Zähler des Widgets; das Nachdenken bleibt im Speicher.

## Modelle

| Wahl                | Modell-ID         | Verwendung                                              | Preis (Ein-/Ausgabe, Hauptzeit) |
| ------------------- | ----------------- | ------------------------------------------------------- | ------------------------------- |
| DeepSeek V4.1 Flash | `deepseek-flash`  | Chat und Router (Standard), liest Bilder, Websuche      | 0,30 $ / 1,20 $ pro Mio. Tokens |
| DeepSeek V4 Pro     | `deepseek-v4-pro` | Das größere Modell, für komplexe Szenen; ohne Bilder    | 1,32 $ / 3,96 $ pro Mio. Tokens |
| Anderes Modell      | deine ID          | Jedes Modell der DeepSeek-Doku (Kosten nicht geschätzt) | —                               |

Geprüft am 3. Dezember 2026 ([Models & Pricing](https://api-docs.deepseek.com/quick_start/pricing)). Eingaben, die schon im Kontext-Cache liegen, kosten fünfzigmal weniger; außerhalb von 01:00–04:00 und 06:00–10:00 UTC an Werktagen kostet alles die Hälfte. `deepseek-flash` folgt der neuesten Flash-Version (heute V4.1-Flash-1017). Beide Modelle: 1M Tokens Kontext, Denkstufen low, high und max.

## Szenen und Widget

![Das Verbrauchs-Widget: Guthaben, Kosten von Tag und Monat, Anfragen und Fehler des Tages, Tokens pro Tag, Modelle, aktueller Preis, letzte Anfrage und letzter Fehler (generierte Illustration, kein Screenshot)](docs/assets/widgets.de.png)

- **Aktion „DeepSeek: mit Websuche fragen“**: Felder `question` (Szenenvariablen erlaubt), `instructions` (optional), `deep` (gründliche Suche, standardmäßig aus); Ausgaben `answer` und `sources` (eine pro Zeile, die zitierten Seiten zuerst). Immer `deepseek-flash` mit dem Werkzeug `deepseek_web_search`, Denken aus (Websuche) oder an (gründliche Suche); das heutige Datum wird dem Modell mitgegeben. Die Suche ist kostenlos; die gelesenen Seiten zählen als Eingabe-Tokens.
- **Aktion „DeepSeek: Guthaben abrufen“**: Ausgaben `balance` (Zahl), `currency` (`USD` oder `CNY`), `available` (Boolean).
- **Auslöser „DeepSeek: Der Assistent hat einen Fehler“**: Variablen `kind` (`auth`, `balance`, `rate_limit`, `model`, `unreachable`, `timeout`, `server`), `message`, `use`, `model`; Filter nach Art. Eine abgelehnte Anfrage (HTTP 400 oder 422, Inhaltsprüfung, ein Modell, das kein Bild liest) betrifft nur sie und löst nichts aus.
- **Auslöser „DeepSeek: Der Assistent antwortet wieder“**: Variable `down_minutes`.
- **Auslöser „DeepSeek: Das Guthaben wird knapp“**: Variablen `balance`, `currency`, `threshold`. Einmal unter dem Warnbetrag der Konfiguration, danach erst wieder nach einer Aufladung (und noch einmal nach einem Neustart, falls es weiterhin darunter liegt).
- **Widget „DeepSeek-Verbrauch“**: Das Guthaben wird bei DeepSeek gelesen (alle 30 Minuten und nach den Anfragen); die Kosten schätzt die Integration aus dem `usage` jeder Antwort, Anfragen außerhalb von Gladys mit demselben Konto fehlen also, und chinesische Feiertage (Nebenzeit) zählen zum vollen Preis. Das Guthaben bleibt die Referenz.

Beispiele:

- _Jeden Morgen um 7:30_ → **mit Websuche fragen** „die drei wichtigsten Nachrichten des Tages in Deutschland, in drei kurzen Sätzen“ → `{{answer}}` per Telegram senden.
- _Wenn das Guthaben knapp wird_ → dem Administrator eine Nachricht senden: „DeepSeek-Guthaben: {{triggerEvent.data.balance}} {{triggerEvent.data.currency}}“.
- _Jeden Montag um 9:00_ → **Guthaben abrufen** → per E-Mail senden.

## Voraussetzungen

- Gladys Assistant **5.3.0** oder neuer (KI-Anbieter); ältere Instanzen können die Integration nicht installieren.
- Ein Konto auf der DeepSeek-Plattform, ein API-Schlüssel von [platform.deepseek.com/api_keys](https://platform.deepseek.com/api_keys) und ein aufgeladenes Guthaben ([aufladen](https://platform.deepseek.com/top_up)). DeepSeek ist Prepaid: Der Assistent stoppt (HTTP 402), wenn das Guthaben aufgebraucht ist. Ein Haushalt gibt weniger als einen Cent bis einige Cent pro Tag aus.

## Installation

- **Aus dem Store**: Integrationen → DeepSeek → Installieren.
- **Über die URL des Repositorys**: Integrationen → externe Integration → `https://github.com/William-De71/gladys-deepseek`.
- **Entwicklermodus**: Starte `npm start` mit den Variablen, die Gladys vorgibt (siehe Entwicklung).

## Konfiguration

| Feld oder Schaltfläche | Standard            | Bedeutung                                                              |
| ---------------------- | ------------------- | ---------------------------------------------------------------------- |
| DeepSeek-API-Schlüssel | —                   | Pflichtfeld, geheim: nie wieder angezeigt, nie protokolliert           |
| Chat-Modell            | DeepSeek V4.1 Flash | Chat, Szenenerstellung, Wochenrückblick                                |
| Router-Modell          | DeepSeek V4.1 Flash | Sortiert jede Nachricht vor der Antwort, ohne Nachdenken, unter 20 s   |
| ID des anderen Modells | —                   | Verwendet, wenn ein Modell auf „Anderes Modell“ steht                  |
| Nachdenken             | niedrig             | Des Chat-Modells: aus, niedrig, hoch, maximal                          |
| Maximale Antwortlänge  | 8192 Tokens         | Nachdenken eingeschlossen                                              |
| Warnung bei Guthaben   | 1                   | Der Auslöser „Guthaben wird knapp“, in der Kontowährung; 0 schaltet ab |
| Verbindung testen      | —                   | Eine kurze Antwort jedes Modells mit seiner Zeit, danach das Guthaben  |

## Verwendung

1. In Gladys (Integrationen → DeepSeek → Konfiguration): Füge den API-Schlüssel ein, wähle die Modelle; drücke **Verbindung testen**.
2. Einstellungen → **Künstliche Intelligenz**: Wähle **DeepSeek** als Anbieter.
3. Sprich im Chat mit Gladys; füge das Widget einem Dashboard hinzu; nutze die Auslöser und die Szenenaktionen in deinen Szenen.

## Entwicklung

```bash
npm install
npm test                       # node --test, eine nachgebildete DeepSeek-API auf 127.0.0.1, nie das Netz
npm run lint                   # ESLint
npm run format:check           # Prettier
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg aus docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
```

Lokal liest das SDK `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` und `GLADYS_INTEGRATION_SELECTOR` (von Gladys im Entwicklermodus vorgegeben), und die Integration liest `TZ`. `DEBUG=gladys-integration-sdk` zeigt die Protokolle des SDK.

Die Tests decken den HTTP-Client ab (Fehler, Guthaben, Keep-alive-Zeilen, gescheiterte Generierungen, Wiederholungen, Fristen), die Modellliste, die Preise (Hauptzeit, Cache-Treffer), den Speicher des Nachdenkens, die Umwandlung in beide Richtungen (`validateAiCompletion` des SDK, Paarung), den Chat-Handler (Modelle je Zweck, Denken, zurückgegebenes Nachdenken, Ausweichwege), die Websuche, den Guthaben-Auslöser, die Zähler, das Widget (`validateWidgetContent`), das Manifest, die vier Sprachen, das Release-Skript und die ganze Integration gegen das nachgebildete Gladys des SDK. `test/structure.test.js` friert jeden Schlüssel ein, den Benutzer speichern.

## Release-Prozess

![Release-Pipeline (Illustration)](docs/assets/release-pipeline.svg)

Jeder Merge auf `main` startet die CI und berechnet dann die Version aus den [Conventional Commits](https://www.conventionalcommits.org/) seit dem letzten Tag: `feat` → Minor, `fix` / `perf` → Patch, `!` oder `BREAKING CHANGE` → Major (ein Minor vor 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` allein veröffentlichen nichts. Der Changelog-Abschnitt wird erzeugt, der Tag gepusht, das Multi-Architektur-Image gebaut, dann erhält `main` den Release-Commit, das GitHub Release wird erstellt, und ein letzter Job prüft das öffentliche Image, den Store-Validator und das Topic.

- Der Titel des Pull Requests wird zum Squash-Commit und dann zur Changelog-Zeile: Schreibe ihn auf Englisch, für den Benutzer (`pr-title.yml` prüft ihn). Bearbeite `CHANGELOG.md` nie von Hand.
- 1.0.0 ist eine Entscheidung: Actions → Release → Run workflow mit `release-as: 1.0.0`. `dry-run` zeigt Version und Notizen, ohne zu veröffentlichen.
- **Geschützter Branch**: Rulesets verlangen einen Pull Request auf `main` und sperren die Tags `v*`; nur der Maintainer und Deploy Keys kommen durch. Das Release pusht mit dem Deploy Key der Umgebung `release` (Secret `RELEASE_DEPLOY_KEY`, nur `main`): Ein Lauf von einem anderen Branch erhält ihn nie. `build.yml` und `github-release.yml` starten nicht bei einem Tag: Das Release ruft sie auf, oder starte sie von Hand (Actions → Run workflow, mit `version` für das Image), um ein Release abzuschließen.
- Mache nach dem ersten Release das Paket auf `ghcr.io` öffentlich (Package settings → Change visibility), sonst kann Gladys es nicht laden.

## Fehlerbehebung

Siehe [docs/de.md](docs/de.md#fehlerbehebung). Melde Probleme mit den Versionen von Gladys und der Integration, den gewählten Modellen, der Denkstufe und der Meldung von **Verbindung testen**. Füge nie deinen API-Schlüssel ein.

## Mitwirken

Issues und Pull Requests sind willkommen, besonders von Leuten mit einem DeepSeek-Schlüssel: Eine scheiternde Anfrage (ohne den Schlüssel) hilft sehr. Führe `npm run format:check && npm run lint && npm test` aus, bevor du einen Pull Request öffnest, und lass jeden gespeicherten Schlüssel unverändert (siehe [CLAUDE.md](CLAUDE.md)).

## Sicherheit

Siehe [SECURITY.md](SECURITY.md): Melde Schwachstellen vertraulich. Der API-Schlüssel ist ein `secret`-Feld: nie protokolliert, nie in `/data` geschrieben, nur per HTTPS an `api.deepseek.com` gesendet.

## Kommende Screenshots

Die Bilder oben sind Illustrationen, keine Screenshots. Echte Screenshots kommen nach `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png` (die Konfiguration mit ihrem Status), `ai-settings.png` (DeepSeek gewählt unter Einstellungen → Künstliche Intelligenz), `chat.png` (ein Chat, der ein Gerät einschaltet), `scene-web-search.png` (die Websuche-Aktion in einer Szene).

## Lizenz

[Apache License 2.0](LICENSE) — siehe auch [NOTICE](NOTICE). DeepSeek ist eine Marke von Hangzhou DeepSeek Artificial Intelligence Co., Ltd. Dieses Projekt ist weder mit DeepSeek verbunden noch von DeepSeek unterstützt oder gesponsert. Danke an die Dokumentation und das SDK von Gladys sowie an die Dokumentation von DeepSeek.
