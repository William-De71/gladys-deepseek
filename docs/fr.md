# DeepSeek

## Présentation

Cette intégration fait tourner l’assistant de Gladys sur **DeepSeek**, qui sert ses propres modèles V4 par une API officielle, à très bas prix. Une fois choisie dans **Paramètres → Intelligence artificielle**, chaque requête d’IA de Gladys part chez DeepSeek : le chat et les appareils qu’il pilote, les scènes qu’il crée, l’action de scène « demander à l’IA » et le résumé hebdomadaire. Elle fonctionne avec votre propre clé DeepSeek, avec ou sans compte Gladys Plus.

Elle ajoute aussi une action de scène qui pose une question **avec recherche web**, une action de scène qui lit le **solde** du compte, trois déclencheurs de scène (l’assistant est en erreur, répond de nouveau, le solde baisse) et un widget de tableau de bord avec le solde, le **coût estimé** du jour et du mois, les requêtes et les jetons.

Sans lien avec DeepSeek. Pas encore testée avec une vraie clé DeepSeek : vos retours sont les bienvenus.

## Prérequis

- Gladys Assistant 5.3.0 ou plus récent.
- Un compte sur la plateforme DeepSeek et une clé d’API : [platform.deepseek.com/api_keys](https://platform.deepseek.com/api_keys) → **Create new API key**.
- **Un solde approvisionné** : DeepSeek est prépayé ([platform.deepseek.com/top_up](https://platform.deepseek.com/top_up)). Chaque réponse est prise sur le solde ; quand il est épuisé, l’assistant s’arrête (erreur 402) jusqu’à la prochaine recharge.
- **Prix** (par million de jetons, heures pleines) : V4.1 Flash 0,30 $ en entrée, 0,006 $ pour l’entrée déjà dans le cache de contexte, 1,20 $ en sortie ; V4 Pro trois à quatre fois plus. **En dehors de 01:00–04:00 et 06:00–10:00 UTC en semaine, tout est à moitié prix** (week-ends et jours fériés chinois compris). La réflexion compte comme de la sortie. Un foyer dépense de moins d’un centime à quelques centimes par jour.
- Ce qui sort de chez vous : chaque message du chat, l’historique, les outils que Gladys propose et leurs résultats (l’état des appareils que l’assistant consulte) et les images du chat partent chez DeepSeek en HTTPS. DeepSeek est une société basée à Hangzhou, en Chine : sa [politique de confidentialité](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html) indique que les données sont stockées en République populaire de Chine et peuvent servir à améliorer ses modèles. Les réponses pilotent vos appareils et créent des scènes.

## Configuration

| Champ ou bouton                          | Par défaut          | Rôle                                                                                       |
| ---------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------ |
| Clé d’API DeepSeek                       | —                   | Obligatoire (elle commence par `sk-`). Jamais réaffichée, jamais journalisée               |
| Modèle du chat                           | DeepSeek V4.1 Flash | Répond au chat, crée les scènes, rédige le résumé hebdomadaire                             |
| Modèle du routeur                        | DeepSeek V4.1 Flash | Trie chaque message avant la réponse, toujours sans réflexion, en moins de 20 secondes     |
| Identifiant de l’autre modèle            | —                   | Seulement pour « Autre modèle » : l’identifiant exact pris dans la doc de DeepSeek         |
| Réflexion du modèle du chat              | Faible              | Désactivée, faible, élevée ou maximale : meilleures scènes, réponses plus lentes et chères |
| Longueur maximale d’une réponse (jetons) | 8192                | Réflexion comprise                                                                         |
| Alerte de solde bas                      | 1                   | Le déclencheur « le solde baisse » part sous ce montant (devise du compte), 0 : désactivé  |
| Tester la connexion                      | —                   | Une réponse courte de chaque modèle avec son temps, puis le solde du compte                |

Le statut de l’écran de configuration indique si DeepSeek accepte la clé et si le solde peut encore payer, sans rien dépenser.

## Utilisation

1. Intégrations → **DeepSeek** → Configuration : collez la clé d’API, gardez les modèles par défaut, appuyez sur **Tester la connexion**.
2. Paramètres → **Intelligence artificielle** : choisissez **DeepSeek**.
3. Parlez à Gladys dans le chat : « allume le salon », « quelle température dans la chambre ? », « crée une scène qui ferme les volets au coucher du soleil ».

### Choisir les modèles

- **DeepSeek V4.1 Flash** (par défaut) : rapide et peu cher, fiable avec les outils, lit les images du chat. `deepseek-flash` désigne toujours la dernière version de Flash.
- **DeepSeek V4 Pro** : le grand modèle, pour des scènes complexes ; trois à quatre fois plus cher, ne lit pas les images.
- **Autre modèle** : n’importe quel identifiant de la [doc de DeepSeek](https://api-docs.deepseek.com/quick_start/pricing), par exemple un successeur. Son coût n’est pas estimé.

Le **mode réflexion** donne de meilleures scènes. Avec des outils, DeepSeek veut la réflexion de chaque réponse précédente de la conversation : l’intégration la garde en mémoire. Après un redémarrage de l’intégration, une conversation en cours continue sans réflexion (une nouvelle réfléchit de nouveau). Le routeur ne réfléchit jamais.

### Widget du tableau de bord

Le widget **Conso DeepSeek** affiche le solde du compte (lu chez DeepSeek toutes les 30 minutes et après les requêtes), le coût estimé du jour et du mois, les requêtes et les erreurs du jour, les jetons par jour sur 30 jours, si DeepSeek répond, les modèles, le tarif en cours (heures pleines ou creuses, jusqu’à quand), la dernière requête et la dernière erreur. Les coûts sont estimés par l’intégration d’après les prix publiés : le solde reste la référence (les jours fériés chinois, en heures creuses, sont comptés au plein tarif).

![Le widget de consommation : solde, coût du jour et du mois, requêtes et erreurs du jour, jetons par jour, modèles, tarif en cours, dernière requête et dernière erreur (illustration générée, pas une capture d’écran)](https://raw.githubusercontent.com/William-De71/gladys-deepseek/main/docs/assets/widgets.fr.png)

### Scènes

- **Action « DeepSeek : demander avec recherche web »** : DeepSeek cherche sur le web avec son propre moteur et répond en quelques phrases. Champs : la question (variables de scène acceptées), des consignes en plus, **recherche approfondie** (le modèle réfléchit, cherche plusieurs fois et ouvre des pages : plus lent, plus de jetons). Sorties : la réponse et les sources, une par ligne. La recherche est gratuite ; les pages lues comptent en jetons d’entrée. Toujours V4.1 Flash, seul modèle doté des outils web.
- **Action « DeepSeek : lire le solde »** : renvoie le solde, sa devise et s’il suffit pour répondre. Gratuit.
- **Déclencheur « DeepSeek : l’assistant est en erreur »** : une fois par panne (clé refusée, solde épuisé, service saturé, modèle indisponible, API injoignable, trop lent, erreur de DeepSeek), avec le type, le message, la requête et le modèle.
- **Déclencheur « DeepSeek : l’assistant répond de nouveau »** : la première réponse après une panne, avec les minutes de panne.
- **Déclencheur « DeepSeek : le solde baisse »** : quand le solde passe sous le montant d’alerte, avec le solde, la devise et le montant. Une fois, puis de nouveau seulement après une recharge (et une fois de plus après un redémarrage s’il est toujours en dessous).

Exemples : chaque matin, demander avec recherche web les actualités du jour et envoyer la réponse par Telegram ; quand le solde baisse, envoyer un message à l’administrateur ; chaque lundi, lire le solde et l’envoyer par e-mail.

## Dépannage

- **« DeepSeek a refusé la clé d’API »** : recopiez la clé depuis platform.deepseek.com/api_keys ; une clé supprimée donne le même message.
- **« Le solde du compte DeepSeek est épuisé »** : rechargez-le sur platform.deepseek.com/top_up. L’assistant répond de nouveau au message suivant.
- **« DeepSeek est chargé »** : trop de requêtes simultanées ou service saturé ; l’intégration réessaie déjà quelques fois. Réessayez dans un moment.
- **« DeepSeek ne connaît pas le modèle »** : l’identifiant est faux ou le modèle retiré ; choisissez un modèle de la liste.
- **« cannot read images »** : choisissez DeepSeek V4.1 Flash comme modèle du chat.
- **« The answer was cut at max_tokens »** : augmentez la longueur maximale d’une réponse.
- **« The content review of DeepSeek refused the answer »** : DeepSeek filtre certains sujets ; reformulez.
- Journaux : Paramètres → Supervision, les journaux de l’intégration. Ne partagez jamais votre clé d’API.
