# Gladys DeepSeek

[English](README.md) · **Français** · [Deutsch](README.de.md) · [Español](README.es.md)

[![Licence : Apache-2.0](https://img.shields.io/badge/licence-Apache--2.0-blue.svg)](LICENSE)
[![Dernière version](https://img.shields.io/github/v/release/William-De71/gladys-deepseek?sort=semver)](https://github.com/William-De71/gladys-deepseek/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-deepseek/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-deepseek/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![DeepSeek pour Gladys Assistant](cover.jpg)

Intégration externe de [Gladys Assistant](https://gladysassistant.com) qui fait tourner l’assistant de Gladys sur **DeepSeek** : ses propres modèles V4 (V4.1 Flash, V4 Pro) par l’API officielle, à très bas prix, avec un mode réflexion pour de meilleures scènes. Une fois choisie dans Paramètres → Intelligence artificielle, le modèle choisi répond au chat, pilote vos appareils, crée des scènes, répond à l’action de scène « demander à l’IA » et rédige le résumé hebdomadaire — avec votre propre clé DeepSeek, avec ou sans compte Gladys Plus.

Documentation utilisateur : [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

Sans lien avec DeepSeek. **Pas encore testée avec une vraie clé DeepSeek** : les requêtes suivent la référence officielle de l’API DeepSeek, et les tests tournent contre une fausse API (seul le refus d’une mauvaise clé a été observé). Vos retours sont les bienvenus.

## Fonctionnalités

- **Fournisseur d’IA** (`type: "ai"`, Gladys 5.3+) : chaque requête d’IA de Gladys part chez DeepSeek — le chat et ses appels d’outils, le routeur d’intention, l’action de scène « demander à l’IA », le résumé hebdomadaire.
- **Deux modèles** : un modèle du chat et un modèle du routeur, parmi DeepSeek V4.1 Flash (par défaut, lit les images du chat), DeepSeek V4 Pro ou tout autre identifiant de modèle DeepSeek.
- **Mode réflexion** du modèle du chat (désactivée, faible, élevée, maximale), la réflexion des réponses précédentes étant gardée en mémoire et renvoyée comme DeepSeek l’exige avec des outils ; le routeur ne réfléchit jamais.
- **Solde et coût** : le solde du compte prépayé lu chez DeepSeek, le coût de chaque réponse estimé d’après les prix publiés, cache de contexte et heures creuses à moitié prix compris.
- **Action de scène « demander avec recherche web »** : DeepSeek cherche sur le web avec son propre moteur (gratuit) et répond brièvement ; l’option **recherche approfondie** réfléchit, cherche plusieurs fois et ouvre des pages. La réponse et les sources sont des sorties.
- **Action de scène « lire le solde »**, gratuite.
- **Déclencheurs de scène** : l’assistant est en erreur (clé refusée, solde épuisé, service saturé, modèle indisponible, API injoignable) et répond de nouveau, une fois par panne ; **le solde baisse** sous un montant de votre choix.
- **Widget de tableau de bord** : solde, coût estimé du jour et du mois, requêtes et erreurs du jour, jetons par jour sur 30 jours, tarif en cours (heures pleines ou creuses), dernière réponse et dernière erreur.
- Bouton **Tester la connexion** ; l’écran de configuration indique si DeepSeek accepte la clé et si le solde peut encore payer, sans rien dépenser.
- Anglais, français, allemand et espagnol.

## Fonctionnement

![Architecture : Gladys parle au conteneur de l’intégration, qui parle à l’API DeepSeek en HTTPS (illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[(Gladys)] -- "requête d’IA (format OpenAI) par WebSocket" --> I[conteneur gladys-deepseek]
  I -- "réponse, événements de scène, widget" --> G
  I -- "HTTPS /chat/completions" --> D[DeepSeek api.deepseek.com]
  I -- "HTTPS /models, /user/balance (gratuits)" --> D
  D -- "fait tourner le modèle" --> M[V4.1 Flash, V4 Pro]
```

Toute la boucle agentique (prompts, outils, historique, redimensionnement des images) reste dans Gladys ; l’intégration choisit le modèle et prépare chaque requête et sa réponse :

```mermaid
sequenceDiagram
  participant U as Utilisateur
  participant G as Gladys
  participant I as Intégration
  participant D as DeepSeek
  U->>G: « Allume le salon »
  G->>I: requête du routeur (purpose intent-classification)
  I->>D: deepseek-flash, réflexion désactivée
  D-->>I: « devices »
  I-->>G: réponse
  G->>I: requête du chat avec les outils des appareils, tool_choice required
  I->>D: deepseek-flash, réflexion activée, reasoning_effort low
  D-->>I: reasoning_content + appel d’outil device_set_value
  I->>I: garde la réflexion, par id d’appel d’outil
  I-->>G: réponse avec tool_calls (sans la réflexion)
  G->>G: exécute l’outil, ajoute le résultat
  G->>I: requête du chat avec le résultat de l’outil
  I->>D: même historique + la réflexion remise (cache de contexte)
  D-->>I: « Le salon est allumé. » + usage
  I-->>G: réponse
  G->>U: « Le salon est allumé. »
```

Ce que gère l’intégration : appels d’outils et résultats toujours appariés (les ids que Gladys écrit pour un appel sans id, comme `unknown`, reçoivent un id stable ; un appel seul reçoit un résultat de remplacement) ; la réflexion de chaque réponse précédente remise dans l’historique, comme l’exige le mode réflexion avec des outils — quand l’une n’est pas connue (après un redémarrage de l’intégration), la requête part sans réflexion plutôt que d’être refusée ; un nouvel essai sans réflexion ou sans `tool_choice` si DeepSeek les refuse ; les générations qui échouent après le HTTP 200 ; les limites que Gladys impose à une réponse. Un 429, un 5xx ou une panne réseau est retenté tant que le délai d’attente du cœur le permet (18 s pour le routeur, 110 s pour le chat).

### Transport

`transports: ["cloud"]` : tout part vers `api.deepseek.com` en HTTPS. **DeepSeek voit chaque message du chat, l’historique, les définitions et résultats des outils (l’état des appareils que l’assistant consulte) et les images du chat**, et les réponses pilotent vos appareils et vos scènes. DeepSeek est basée à Hangzhou, en Chine ; sa [politique de confidentialité](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html) indique que les données sont stockées en République populaire de Chine et peuvent servir à améliorer ses modèles. Gladys ne se rabat jamais sur Gladys Plus quand DeepSeek échoue : le chat dit ce qui ne va pas. `/data` ne garde que les compteurs du widget ; la réflexion reste en mémoire.

## Modèles

| Choix               | Identifiant       | Usage                                                       | Prix (entrée / sortie, plein) |
| ------------------- | ----------------- | ----------------------------------------------------------- | ----------------------------- |
| DeepSeek V4.1 Flash | `deepseek-flash`  | Chat et routeur (par défaut), lit les images, recherche web | 0,30 $ / 1,20 $ par M jetons  |
| DeepSeek V4 Pro     | `deepseek-v4-pro` | Le grand modèle, pour les scènes complexes ; sans images    | 1,32 $ / 3,96 $ par M jetons  |
| Autre modèle        | votre identifiant | Tout modèle de la doc de DeepSeek (coût non estimé)         | —                             |

Vérifié le 3 décembre 2026 ([Models & Pricing](https://api-docs.deepseek.com/quick_start/pricing)). L’entrée déjà dans le cache de contexte coûte cinquante fois moins ; en dehors de 01:00–04:00 et 06:00–10:00 UTC en semaine, tout est à moitié prix. `deepseek-flash` suit la dernière version de Flash (V4.1-Flash-1017 aujourd’hui). Les deux modèles : 1M de jetons de contexte, efforts de réflexion low, high et max.

## Scènes et widget

![Le widget de consommation : solde, coût du jour et du mois, requêtes et erreurs du jour, jetons par jour, modèles, tarif en cours, dernière requête et dernière erreur (illustration générée, pas une capture d’écran)](docs/assets/widgets.fr.png)

- **Action « DeepSeek : demander avec recherche web »** : champs `question` (variables de scène acceptées), `instructions` (facultatif), `deep` (recherche approfondie, désactivée par défaut) ; sorties `answer` et `sources` (une par ligne, les pages citées d’abord). Toujours `deepseek-flash` avec l’outil `deepseek_web_search`, réflexion coupée (recherche web) ou activée (recherche approfondie) ; la date du jour est donnée au modèle. La recherche est gratuite ; les pages lues comptent en jetons d’entrée.
- **Action « DeepSeek : lire le solde »** : sorties `balance` (nombre), `currency` (`USD` ou `CNY`), `available` (booléen).
- **Déclencheur « DeepSeek : l’assistant est en erreur »** : variables `kind` (`auth`, `balance`, `rate_limit`, `model`, `unreachable`, `timeout`, `server`), `message`, `use`, `model` ; filtre par type. Une requête refusée (HTTP 400 ou 422, revue de contenu, modèle qui ne lit pas une image) ne concerne qu’elle et ne déclenche rien.
- **Déclencheur « DeepSeek : l’assistant répond de nouveau »** : variable `down_minutes`.
- **Déclencheur « DeepSeek : le solde baisse »** : variables `balance`, `currency`, `threshold`. Une fois sous le montant d’alerte de la configuration, de nouveau seulement après une recharge (et une fois de plus après un redémarrage s’il est toujours en dessous).
- **Widget « Conso DeepSeek »** : le solde est lu chez DeepSeek (toutes les 30 minutes et après les requêtes) ; les coûts sont estimés par l’intégration d’après le `usage` de chaque réponse, donc les requêtes faites hors de Gladys avec le même compte n’y sont pas, et les jours fériés chinois (heures creuses) comptent au plein tarif. Le solde reste la référence.

Exemples :

- _Chaque matin à 7 h 30_ → **demander avec recherche web** « les trois principales actualités du jour en France, en trois phrases courtes » → envoyer `{{answer}}` par Telegram.
- _Quand le solde baisse_ → envoyer un message à l’administrateur : « Solde DeepSeek : {{triggerEvent.data.balance}} {{triggerEvent.data.currency}} ».
- _Chaque lundi à 9 h_ → **lire le solde** → l’envoyer par e-mail.

## Prérequis

- Gladys Assistant **5.3.0** ou plus récent (fournisseurs d’IA) ; les instances plus anciennes ne peuvent pas installer l’intégration.
- Un compte sur la plateforme DeepSeek, une clé d’API créée sur [platform.deepseek.com/api_keys](https://platform.deepseek.com/api_keys) et un solde approvisionné ([recharger](https://platform.deepseek.com/top_up)). DeepSeek est prépayé : l’assistant s’arrête (HTTP 402) quand le solde est épuisé. Un foyer dépense de moins d’un centime à quelques centimes par jour.

## Installation

- **Depuis le store** : Intégrations → DeepSeek → Installer.
- **Depuis l’URL du dépôt** : Intégrations → intégration externe → `https://github.com/William-De71/gladys-deepseek`.
- **Mode développeur** : lancez `npm start` avec les variables données par Gladys (voir Développement).

## Configuration

| Champ ou bouton        | Par défaut          | Rôle                                                                     |
| ---------------------- | ------------------- | ------------------------------------------------------------------------ |
| Clé d’API DeepSeek     | —                   | Obligatoire, secrète : jamais réaffichée, jamais journalisée             |
| Modèle du chat         | DeepSeek V4.1 Flash | Chat, création de scènes, résumé hebdomadaire                            |
| Modèle du routeur      | DeepSeek V4.1 Flash | Trie chaque message avant la réponse, sans réflexion, en moins de 20 s   |
| Identifiant de l’autre | —                   | Utilisé quand un modèle est réglé sur « Autre modèle »                   |
| Réflexion              | faible              | Du modèle du chat : désactivée, faible, élevée, maximale                 |
| Longueur maximale      | 8192 jetons         | Réflexion comprise                                                       |
| Alerte de solde bas    | 1                   | Le déclencheur « le solde baisse », dans la devise du compte ; 0 : coupé |
| Tester la connexion    | —                   | Une réponse courte de chaque modèle avec son temps, puis le solde        |

## Utilisation

1. Dans Gladys (Intégrations → DeepSeek → Configuration) : collez la clé d’API, choisissez les modèles ; appuyez sur **Tester la connexion**.
2. Paramètres → **Intelligence artificielle** : choisissez **DeepSeek** comme fournisseur.
3. Parlez à Gladys dans le chat ; ajoutez le widget à un tableau de bord ; utilisez les déclencheurs et les actions de scène dans vos scènes.

## Développement

```bash
npm install
npm test                       # node --test, une fausse API DeepSeek sur 127.0.0.1, jamais le réseau
npm run lint                   # ESLint
npm run format:check           # Prettier
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg depuis docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
```

En local, le SDK lit `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` et `GLADYS_INTEGRATION_SELECTOR` (donnés par Gladys en mode développeur), et l’intégration lit `TZ`. `DEBUG=gladys-integration-sdk` affiche les journaux du SDK.

Les tests couvrent le client HTTP (erreurs, solde, lignes d’attente, générations échouées, nouveaux essais, délais), la liste des modèles, les prix (heures pleines, cache), la mémoire de réflexion, la conversion dans les deux sens (`validateAiCompletion` du SDK, appariement), le gestionnaire du chat (modèles par usage, réflexion, réflexion renvoyée, replis), la recherche web, le déclencheur de solde, les compteurs, le widget (`validateWidgetContent`), le manifeste, les quatre langues, le script de release et l’intégration entière contre le faux Gladys du SDK. `test/structure.test.js` fige chaque clé que les utilisateurs stockent.

## Processus de release

![Pipeline de release (illustration)](docs/assets/release-pipeline.svg)

Chaque fusion sur `main` lance la CI, puis calcule la version depuis les [Conventional Commits](https://www.conventionalcommits.org/) depuis le dernier tag : `feat` → mineure, `fix` / `perf` → correctif, `!` ou `BREAKING CHANGE` → majeure (une mineure avant 1.0.0) ; `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` seuls ne publient rien. La section du changelog est générée, le tag poussé, l’image multi-architecture construite, puis `main` reçoit le commit de release, la GitHub Release est créée et un dernier job vérifie l’image publique, le validateur du store et le topic.

- Le titre de la pull request devient le commit squash, puis la ligne du changelog : écrivez-le en anglais, pour l’utilisateur (`pr-title.yml` le vérifie). Ne modifiez jamais `CHANGELOG.md` à la main.
- La 1.0.0 est une décision : Actions → Release → Run workflow avec `release-as: 1.0.0`. `dry-run` montre la version et les notes sans rien publier.
- **Branche protégée** : des rulesets imposent une pull request sur `main` et verrouillent les tags `v*` ; seuls le mainteneur et les deploy keys passent. La release pousse avec la deploy key de l’environnement `release` (secret `RELEASE_DEPLOY_KEY`, `main` seulement) : un run depuis une autre branche ne l’obtient jamais. `build.yml` et `github-release.yml` ne démarrent pas sur un tag : la release les appelle, ou lancez-les à la main (Actions → Run workflow, avec `version` pour l’image) pour finir une release.
- Après la première release, rendez public le package `ghcr.io` (Package settings → Change visibility), sinon Gladys ne peut pas le télécharger.

## Dépannage

Voir [docs/fr.md](docs/fr.md#dépannage). Signalez un problème avec les versions de Gladys et de l’intégration, les modèles choisis, le niveau de réflexion et le message de **Tester la connexion**. Ne collez jamais votre clé d’API.

## Contribuer

Les issues et pull requests sont les bienvenues, surtout de la part de personnes ayant une clé DeepSeek : une requête qui échoue (sans la clé) aide beaucoup. Lancez `npm run format:check && npm run lint && npm test` avant d’ouvrir une pull request, et gardez chaque clé stockée inchangée (voir [CLAUDE.md](CLAUDE.md)).

## Sécurité

Voir [SECURITY.md](SECURITY.md) : signalez les failles en privé. La clé d’API est un champ `secret` : jamais journalisée, jamais écrite dans `/data`, envoyée seulement à `api.deepseek.com` en HTTPS.

## Captures à venir

Les images ci-dessus sont des illustrations, pas des captures. Les vraies captures iront dans `docs/assets/screenshots/` (PNG, 1280 × 800) : `configuration.png` (la configuration avec son statut), `ai-settings.png` (DeepSeek choisi dans Paramètres → Intelligence artificielle), `chat.png` (un chat qui allume un appareil), `scene-web-search.png` (l’action de recherche web dans une scène).

## Licence

[Licence Apache 2.0](LICENSE) — voir aussi [NOTICE](NOTICE). DeepSeek est une marque de Hangzhou DeepSeek Artificial Intelligence Co., Ltd. Ce projet n’est ni affilié à DeepSeek, ni approuvé, ni soutenu par DeepSeek. Merci à la documentation et au SDK de Gladys, et à la documentation de DeepSeek.
