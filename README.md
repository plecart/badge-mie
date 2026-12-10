![Badge Mie, la semaine en cours et le widget de pointage](docs/banniere.png)

# Badge Mie

Le code source de Badge Mie, une application Android pour pointer mes heures d'arrivée et de
départ, y compris là où le réseau ne passe pas.

C'est un petit projet personnel : quelques utilisateurs, chacun son jeton, une installation par
APK, ni store ni compte, et le minimum de pièces mobiles.

## Ce que fait l'application

- **La semaine en cours sur un écran**, du lundi au dimanche : pour chaque jour, l'arrivée, le
  départ et la durée, en vert dès une journée pointée, 8 h 30 par défaut ; en haut, la semaine et
  son année, puis le total d'heures sur l'objectif de cinq journées, 42 h 30 par défaut. Un
  glissement horizontal change de semaine, vers les semaines passées comme vers les semaines à
  venir, consultables sans être modifiables. La journée en cours compte en direct : sa durée et le
  total avancent à chaque minute. Le samedi, le dimanche et les jours fériés sont grisés, mais on
  peut y pointer ; un férié non pointé du lundi au vendredi compte une journée.
- **Régler la durée de sa journée** : l'engrenage en haut à droite ouvre l'écran Réglages, où la
  durée d'une journée se choisit à la minute avec le sélecteur natif d'Android. Elle est
  enregistrée dès la validation, et refusée sans réseau. Changer la durée recalcule aussi les
  semaines passées : c'est une valeur unique, sans historique, et les heures pointées ne bougent
  pas.
- **Pointer d'un geste** : un seul bouton, à maintenir environ une demi-seconde, qui pointe l'arrivée
  puis le départ. « Annuler » reste visible cinq secondes.
- **Corriger à la main** n'importe quelle heure, avec le sélecteur natif d'Android.
- **Hors ligne d'abord** : l'heure enregistrée est celle du geste, gardée sur le téléphone puis
  envoyée dès que le réseau revient. En haut à droite, un indicateur dit combien de jours sont
  « En attente d'envoi », et « Enregistré » apparaît quelques secondes quand le dernier est parti.
- **Pas de compte** : chacun son jeton, saisi une fois au premier lancement et gardé dans le
  stockage sécurisé du téléphone. Sur un même téléphone, chaque jeton a ses données locales,
  rangées sous son empreinte : en saisir un autre ouvre un rangement vide, que le serveur remplit.
- **Un widget d'écran d'accueil** de 2×2 cases, qui s'étire ou se réduit en hauteur jusqu'à une
  rangée : sur une ligne l'arrivée et le départ du jour, et une pastille qui dit si tout est
  envoyé ; juste en dessous un bouton « Badger » qui pointe en deux touchers. Le premier l'arme :
  il s'inverse en « Confirmer », et un petit chiffre décompte les 3 s qui restent ; le second
  pointe, par le même chemin que l'application. Toucher une heure ouvre l'application.

## Où en est le projet

- **Fait** : la [version 1.0.0](https://github.com/plecart/badge-mie/releases/tag/v1.0.0), du
  lundi au vendredi : l'API, l'application, le pointage hors ligne et l'APK ; puis la
  [version 1.1.1](https://github.com/plecart/badge-mie/releases/tag/v1.1.1) : la semaine sur
  sept jours avec les jours fériés, et le widget Android ; puis la
  [version 1.2.0](https://github.com/plecart/badge-mie/releases/tag/v1.2.0) : la semaine qui
  se change d'un glissement, le total lu sur l'objectif de 42 h 30 et des horaires alignés ; puis
  la [version 1.3.0](https://github.com/plecart/badge-mie/releases/tag/v1.3.0) : plusieurs
  utilisateurs, chacun avec son jeton, et la durée de la journée réglable.
- **À venir** : les congés posés dans un calendrier et un rappel quand un pointage manque.

Le découpage vit dans les [issues](https://github.com/plecart/badge-mie/issues) et les
[milestones](https://github.com/plecart/badge-mie/milestones).

## Architecture

```mermaid
flowchart LR
    subgraph T [Téléphone Android]
        A[Application Expo] --> Q[(File d'envoi locale)]
    end
    Q -- HTTPS · jeton --> F
    A -- lecture de la semaine --> F
    subgraph N [Neon · aws-eu-central-1]
        F[Neon Function<br/>Hono] --> P[(Postgres)]
    end
    E[EAS Build] -- APK --> T
```

- **L'application ne parle jamais à Postgres** : une Neon Function, à côté de la base, expose
  quatre routes : `GET /semaines/:lundi` et `PUT /jours/:date` pour les journées, `GET` et
  `PUT /reglages` pour la durée de la journée de travail.
- **Local d'abord, envoi ensuite** : chaque `PUT /jours` porte l'état complet d'un jour et le
  dernier écrit l'emporte, si bien que rejouer un envoi n'abîme rien.
- **Un jeton par utilisateur plutôt qu'un compte** : la base n'en garde que l'empreinte SHA-256,
  par laquelle la Function retrouve l'utilisateur ; une requête ne lit et n'écrit que ses
  pointages, et un jeton inconnu est refusé. Le jeton n'est jamais compilé dans l'APK (ADR-0001,
  « Décision », point 3).
- **Un calendrier pur** : le paquet `week/`, sans réseau ni horloge, est partagé par
  l'application et l'API.
- **Deux environnements** : la pré-prod, branche Neon `preprod`, que la CI redéploie à chaque
  merge sur `main` dont la CI est verte ; la production, branche Neon `main`, déployée à chaque
  tag `v*` posé sur un commit de `main` à la CI verte
  (`.github/workflows/deploiement.yml`). Le build de développement vise la pré-prod, l'APK la
  production.
- **L'APK se construit dans le cloud, à la release seulement** : EAS Build le produit ; en
  développement, l'app et son widget tournent sur l'émulateur d'Android Studio, dans un build de
  développement construit sur le poste (`npm run android -w app`, avec `JAVA_HOME` sur un JDK 17
  ou plus ; sous Windows, un plugin raccourcit les chemins du C++ généré, et le build aboutit
  depuis une racine de 5 comme de 60 caractères, mesuré dans la ligne `run local` de
  `.claude/pipeline.config.md`).

## Les jetons

Le mainteneur les émet depuis son poste, connecté à Neon par la CLI `neon` (devDependency
d'`api/`), avec le script `jeton` lancé depuis la racine du dépôt. `--branch main` vise la
production, `--branch preprod` la pré-prod : chaque branche Neon a ses utilisateurs et leurs
jetons. Le jeton s'affiche **une seule fois** ; la base n'en garde que l'empreinte, si bien qu'un
jeton perdu ne se retrouve pas : il se tourne.

### Émettre un jeton

```sh
npm run jeton -w api -- creer <nom> --branch main
```

crée l'utilisateur `<nom>` et affiche son jeton, à transmettre à la personne, qui le colle au
premier lancement de l'application. Un nom déjà pris est refusé, sans rien écrire.

### Tourner un jeton

Quand un jeton a fui, ou que la personne l'a perdu :

1. **Faire ouvrir l'application à la personne, avec du réseau**, si elle a encore son téléphone :
   ses pointages en attente partent. Un pointage encore en attente au moment de la rotation reste
   rangé sous l'ancien jeton et ne part jamais ; son heure se ressaisit à la main.
2. Tourner le jeton :

   ```sh
   npm run jeton -w api -- tourner <nom> --branch main
   ```

   Le nouveau jeton s'affiche, une seule fois. L'ancien est refusé dès la requête suivante ; les
   pointages de la personne restent. Un nom inconnu est refusé, sans rien écrire.
3. Lui transmettre le nouveau jeton : refusée, l'application efface l'ancien et revient à l'écran
   du jeton, où elle le colle.

### Mise en service de plusieurs utilisateurs

La migration `api/sql/0002_utilisateurs.sql` crée la table `utilisateur` et rattache les pointages
déjà enregistrés à un premier utilisateur, dont le jeton est celui déjà en service : ni le
téléphone ni le build de développement ne ressaisissent rien. L'ancienne Function ne marche pas
sur le nouveau schéma, ni la nouvelle sur l'ancien : chaque branche Neon se migre peu avant que la
nouvelle Function y soit déployée, la pré-prod d'abord, la production ensuite.

Sur le téléphone, la nouvelle version range la File d'envoi et les semaines sous l'empreinte du
jeton : au premier lancement de l'application ou du widget, celles de l'ancienne version y passent,
sans rien ressaisir ni perdre de pointage en attente. L'empreinte se calcule par `expo-crypto`, un
module natif : le build de développement se reconstruit (`npm run android -w app`), et l'APK suit à
la release.

Dans les commandes, `<nom>` est le nom du premier utilisateur, et `<VARIABLE>` celui de la
variable qui porte le jeton en service dans `api/.env.local`, que le script `migrer` charge : la
valeur passe à la base sans être affichée, et la base n'en garde que l'empreinte.

1. **La pré-prod, avant le merge** de la PR qui apporte la migration :

   ```sh
   npm run migrer -w api -- sql/0002_utilisateurs.sql --branch preprod --param nom=<nom> --param jeton=env:<VARIABLE>
   ```

   Le script affiche le relevé de `presence` avant et après la migration : le même nombre de
   lignes, et aucune sans utilisateur. Jusqu'au merge, dont la CI déploie la nouvelle Function sur
   la pré-prod, les envois du build de développement échouent : ses pointages attendent dans la
   File d'envoi.
2. **La production, à la release**, juste avant de poser le tag `v*` qui déploie la Function : la
   même commande, avec `--branch main`. Pendant les quelques minutes qui séparent la migration du
   déploiement, l'ancienne Function échoue (`on conflict (jour)`) ; les pointages faits
   entre-temps attendent dans la File d'envoi et partent ensuite. L'APK en service marche avec la
   nouvelle Function : le nouvel APK peut suivre le tag.
3. **Retirer l'ancien jeton de la Function**, sur chaque branche, une fois la nouvelle Function
   déployée. Un déploiement par `api/neon.ts` laisse en place une variable qu'il ne déclare plus
   (README de `@neon/config`, « Function env ») ; `neon functions deploy` la supprime par une
   valeur vide (`--env KEY=`, doc Neon, « Environment variables »). Il redéploie le code du poste,
   empaqueté comme par `npm run deploy` : le lancer depuis le commit que la CI vient de déployer
   sur cette branche, la tête de `main` pour la pré-prod, celui du tag `v*` pour la production.

   ```sh
   npm exec -w api -- neon functions deploy api --src src/index.ts --env <VARIABLE>= --branch <branche> --project-id odd-dust-57204582
   ```

   Puis vérifier que la variable a quitté la liste de la Function, qui n'en montre que les noms :

   ```sh
   npm exec -w api -- neon functions get api --list-env-variables --branch <branche> --project-id odd-dust-57204582
   ```

   Éprouvé sur la pré-prod le 2026-12-06 : la liste des variables de la Function est vide après le
   geste, et la Function garde son nom. S'il échoue, la console Neon.
4. Une fois les deux branches migrées, plus aucune commande du projet n'a besoin d'`api/.env.local`.

## Stack

| Couche | Technologies |
|---|---|
| Application | Expo, React Native, React, TypeScript |
| API | Neon Functions, Hono, node-postgres |
| Données | PostgreSQL sur Neon |
| Build | EAS Build (APK) |
| Outillage | npm workspaces, Vitest, ESLint, Prettier, GitHub Actions, Dependabot |

## Qualité

- **Tests** : Vitest sur toute la logique (calendrier de semaine, pointage du jour, file d'envoi,
  gestionnaire, hauteurs et mise en page du widget — sa bibliothèque mockée —, API) ; les écrans
  et le rendu du widget, eux, se valident à l'œil.
- **CI à chaque PR** : audit des dépendances, lint, format, typecheck et tests.

## Les décisions

Les choix structurants sont dans les ADR — le contexte, les options écartées et pourquoi :
l'[ADR-0001](docs/adr/0001-stack-et-architecture.md) pour la stack et l'architecture,
l'[ADR-0002](docs/adr/0002-widget-android.md) pour le widget Android. Le raisonnement du PRD et
des amendements est archivé dans [`docs/archive/`](docs/archive/).

## Une pipeline de développement par agents IA

Ce projet est développé avec une pipeline pilotée par des agents
([Claude Code](https://claude.com/claude-code)) : des issues triées par une machine à états, un
cycle de PR en TDD, des relectures à contexte vierge, des rôles d'agents choisis selon ce qu'ils
ont le droit de décider, et un humain qui garde les décisions de produit et le merge.

- [`CLAUDE.md`](CLAUDE.md) et [`CONTRIBUTING.md`](CONTRIBUTING.md) décrivent le fonctionnement ;
- [`.claude/skills/`](.claude/skills/) contient les skills de la pipeline ;
- [`.claude/agents/`](.claude/agents/) définit les rôles ;
- [`.claude/rules/`](.claude/rules/) porte les règles toujours actives.

L'historique des issues et des PR montre la pipeline au travail.

## Licence

Code, contenu et visuels : tous droits réservés. Le dépôt est public pour être lu, pas pour être
réutilisé.

Les skills, icônes et polices de tiers copiés dans `.claude/` restent sous leur propre licence :
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
