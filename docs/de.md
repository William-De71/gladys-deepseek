# DeepSeek

## Überblick

Diese Integration lässt den Assistenten von Gladys auf **DeepSeek** laufen, das seine eigenen V4-Modelle über eine offizielle API zu einem sehr niedrigen Preis anbietet. Sobald du sie unter **Einstellungen → Künstliche Intelligenz** wählst, geht jede KI-Anfrage von Gladys an DeepSeek: der Chat und die Geräte, die er steuert, die Szenen, die er erstellt, die Szenenaktion „KI fragen“ und der Wochenrückblick. Sie funktioniert mit deinem eigenen DeepSeek-Schlüssel, mit oder ohne Gladys-Plus-Konto.

Dazu kommen eine Szenenaktion, die eine Frage **mit Websuche** stellt, eine Szenenaktion, die das **Guthaben** des Kontos liest, drei Szenenauslöser (der Assistent hat einen Fehler, antwortet wieder, das Guthaben wird knapp) und ein Dashboard-Widget mit dem Guthaben, den **geschätzten Kosten** des Tages und des Monats, den Anfragen und den Tokens.

Nicht mit DeepSeek verbunden. Noch nicht mit einem echten DeepSeek-Schlüssel getestet: Rückmeldungen sind willkommen.

## Voraussetzungen

- Gladys Assistant 5.3.0 oder neuer.
- Ein Konto auf der DeepSeek-Plattform und ein API-Schlüssel: [platform.deepseek.com/api_keys](https://platform.deepseek.com/api_keys) → **Create new API key**.
- **Ein aufgeladenes Guthaben**: DeepSeek ist Prepaid ([platform.deepseek.com/top_up](https://platform.deepseek.com/top_up)). Jede Antwort wird vom Guthaben abgezogen; ist es aufgebraucht, stoppt der Assistent (Fehler 402) bis zur nächsten Aufladung.
- **Preise** (pro Million Tokens, Hauptzeit): V4.1 Flash 0,30 $ für die Eingabe, 0,006 $ für Eingaben, die schon im Kontext-Cache liegen, 1,20 $ für die Ausgabe; V4 Pro drei- bis viermal so viel. **Außerhalb von 01:00–04:00 und 06:00–10:00 UTC an Werktagen kostet alles die Hälfte** (Wochenenden und chinesische Feiertage eingeschlossen). Das Nachdenken zählt als Ausgabe. Ein Haushalt gibt weniger als einen Cent bis einige Cent pro Tag aus.
- Was dein Zuhause verlässt: jede Chat-Nachricht, der Verlauf, die Werkzeuge, die Gladys anbietet, und ihre Ergebnisse (der Zustand der Geräte, die der Assistent liest) und die Bilder des Chats gehen per HTTPS an DeepSeek. DeepSeek ist ein Unternehmen mit Sitz in Hangzhou, China: Laut seiner [Datenschutzerklärung](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html) werden die Daten in der Volksrepublik China gespeichert und können zur Verbesserung seiner Modelle dienen. Die Antworten steuern deine Geräte und erstellen Szenen.

## Konfiguration

| Feld oder Schaltfläche         | Standard            | Bedeutung                                                                            |
| ------------------------------ | ------------------- | ------------------------------------------------------------------------------------ |
| DeepSeek-API-Schlüssel         | —                   | Pflichtfeld (er beginnt mit `sk-`). Nie wieder angezeigt, nie protokolliert          |
| Chat-Modell                    | DeepSeek V4.1 Flash | Beantwortet den Chat, erstellt Szenen, schreibt den Wochenrückblick                  |
| Router-Modell                  | DeepSeek V4.1 Flash | Sortiert jede Nachricht vor der Antwort, immer ohne Nachdenken, in unter 20 Sekunden |
| ID des anderen Modells         | —                   | Nur für „Anderes Modell“: die genaue ID aus der DeepSeek-Dokumentation               |
| Nachdenken des Chat-Modells    | Niedrig             | Aus, niedrig, hoch oder maximal: bessere Szenen, langsamere und teurere Antworten    |
| Maximale Antwortlänge (Tokens) | 8192                | Nachdenken eingeschlossen                                                            |
| Warnung bei niedrigem Guthaben | 1                   | Der Auslöser „Guthaben wird knapp“ greift unter diesem Betrag (Kontowährung), 0: aus |
| Verbindung testen              | —                   | Eine kurze Antwort jedes Modells mit seiner Zeit, danach das Guthaben des Kontos     |

Der Status im Konfigurationsbildschirm zeigt, ob DeepSeek den Schlüssel akzeptiert und ob das Guthaben noch reicht, ohne etwas auszugeben.

## Nutzung

1. Integrationen → **DeepSeek** → Konfiguration: Füge den API-Schlüssel ein, behalte die Standardmodelle, drücke **Verbindung testen**.
2. Einstellungen → **Künstliche Intelligenz**: Wähle **DeepSeek**.
3. Sprich im Chat mit Gladys: „Schalte das Wohnzimmer ein“, „Wie warm ist es im Schlafzimmer?“, „Erstelle eine Szene, die bei Sonnenuntergang die Rollläden schließt“.

### Die Modelle wählen

- **DeepSeek V4.1 Flash** (Standard): schnell und günstig, zuverlässig mit Werkzeugen, liest die Bilder des Chats. `deepseek-flash` zeigt immer auf die neueste Flash-Version.
- **DeepSeek V4 Pro**: das größere Modell, für komplexe Szenen; drei- bis viermal so teuer, liest keine Bilder.
- **Anderes Modell**: jede ID aus der [DeepSeek-Dokumentation](https://api-docs.deepseek.com/quick_start/pricing), etwa ein Nachfolger. Seine Kosten werden nicht geschätzt.

Der **Denkmodus** ergibt bessere Szenen. Mit Werkzeugen braucht DeepSeek das Nachdenken jeder früheren Antwort des Gesprächs: Die Integration hält es im Speicher. Nach einem Neustart der Integration läuft ein laufendes Gespräch ohne Nachdenken weiter (ein neues denkt wieder nach). Der Router denkt nie nach.

### Dashboard-Widget

Das Widget **DeepSeek-Verbrauch** zeigt das Guthaben des Kontos (alle 30 Minuten und nach den Anfragen bei DeepSeek gelesen), die geschätzten Kosten des Tages und des Monats, die Anfragen und Fehler des Tages, die Tokens pro Tag über 30 Tage, ob DeepSeek antwortet, die Modelle, den aktuellen Preis (Haupt- oder Nebenzeit, bis wann), die letzte Anfrage und den letzten Fehler. Die Kosten schätzt die Integration nach den veröffentlichten Preisen: Das Guthaben bleibt die Referenz (chinesische Feiertage, die zur Nebenzeit zählen, werden zum vollen Preis gerechnet).

![Das Verbrauchs-Widget: Guthaben, Kosten des Tages und des Monats, Anfragen und Fehler des Tages, Tokens pro Tag, Modelle, aktueller Preis, letzte Anfrage und letzter Fehler (generierte Illustration, kein Screenshot)](https://raw.githubusercontent.com/William-De71/gladys-deepseek/main/docs/assets/widgets.de.png)

### Szenen

- **Aktion „DeepSeek: mit Websuche fragen“**: DeepSeek sucht mit seiner eigenen Suchmaschine im Web und antwortet in wenigen Sätzen. Felder: die Frage (Szenenvariablen erlaubt), zusätzliche Anweisungen, **gründliche Suche** (das Modell denkt nach, sucht mehrmals und öffnet Seiten: langsamer, mehr Tokens). Ausgaben: die Antwort und die Quellen, eine pro Zeile. Die Suche ist kostenlos; die gelesenen Seiten zählen als Eingabe-Tokens. Immer V4.1 Flash, das einzige Modell mit den Web-Werkzeugen.
- **Aktion „DeepSeek: Guthaben abrufen“**: liefert das Guthaben, seine Währung und ob es zum Antworten reicht. Kostenlos.
- **Auslöser „DeepSeek: Der Assistent hat einen Fehler“**: einmal pro Ausfall (Schlüssel abgelehnt, Guthaben aufgebraucht, Dienst ausgelastet, Modell nicht verfügbar, API nicht erreichbar, zu langsam, DeepSeek-Fehler), mit Art, Meldung, Anfrage und Modell.
- **Auslöser „DeepSeek: Der Assistent antwortet wieder“**: die erste Antwort nach einem Ausfall, mit den Minuten des Ausfalls.
- **Auslöser „DeepSeek: Das Guthaben wird knapp“**: wenn das Guthaben unter den Warnbetrag fällt, mit Guthaben, Währung und Betrag. Einmal, danach erst wieder nach einer Aufladung (und noch einmal nach einem Neustart, falls es weiterhin darunter liegt).

Beispiele: jeden Morgen mit Websuche nach den Nachrichten des Tages fragen und die Antwort per Telegram senden; wenn das Guthaben knapp wird, dem Administrator eine Nachricht senden; jeden Montag das Guthaben abrufen und per E-Mail senden.

## Fehlerbehebung

- **„DeepSeek hat den API-Schlüssel abgelehnt“**: Kopiere den Schlüssel erneut von platform.deepseek.com/api_keys; ein gelöschter Schlüssel ergibt dieselbe Meldung.
- **„Das Guthaben des DeepSeek-Kontos ist aufgebraucht“**: Lade es auf platform.deepseek.com/top_up auf. Der Assistent antwortet bei der nächsten Nachricht wieder.
- **„DeepSeek ist ausgelastet“**: zu viele gleichzeitige Anfragen oder ein überlasteter Dienst; die Integration versucht es bereits einige Male erneut. Versuche es gleich noch einmal.
- **„DeepSeek kennt das Modell nicht“**: Die ID ist falsch oder das Modell eingestellt; wähle ein Modell aus der Liste.
- **„cannot read images“**: Wähle DeepSeek V4.1 Flash als Chat-Modell.
- **„The answer was cut at max_tokens“**: Erhöhe die maximale Antwortlänge.
- **„The content review of DeepSeek refused the answer“**: DeepSeek filtert manche Themen; formuliere anders.
- Protokolle: Einstellungen → Überwachung, die Protokolle der Integration. Teile nie deinen API-Schlüssel.
