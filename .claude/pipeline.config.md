# Configuration pipeline

## Dépôt GitHub
- repo : `plecart/badge-mie` (privé)
- branche trunk : `main`

## Sources de vérité
Ordre de normativité : **en cas de contradiction, le rang le plus haut l'emporte**. Lu par le skill
`contradiction` et par la règle `.claude/rules/decisions-vs-doc.md`.

| Rang | Fichier | Portée | Où s'inscrit un amendement |
|---|---|---|---|
| 1 | `docs/adr/0001-stack-et-architecture.md` | stack, architecture, sécurité (un jeton par utilisateur), modèle de données, API, comportement hors ligne, variante d'écran retenue (« Pouce ») | le § concerné ; une décision qui le remplace passe par un nouvel ADR (`docs/adr/000N-…`) qui marque l'ancien « Remplacé » |
| 1 | `docs/adr/0002-widget-android.md` | la bibliothèque du widget Android et son fonctionnement : pointage hors de l'app ouverte, état armé et retour seul, mise à jour depuis l'app | le § concerné ; une décision qui le remplace passe par un nouvel ADR (`docs/adr/000N-…`) qui marque l'ancien « Remplacé » |
| n | issues GitHub ouvertes | découpage et planification, **dérivés** des rangs supérieurs | le corps de l'issue, jamais un commentaire — voir `repercussions` |

**Non normatif :** `docs/archive/` — le raisonnement et les options écartées ; rien ne s'y décide.

Toute référence croisée cite un **§ ou un titre de section**, jamais un numéro de ligne.

## Stack
- langages : TypeScript
- frameworks : Expo (React Native) pour `app/` ; Hono sur une Neon Function pour `api/`
- gestionnaire de paquets : npm (workspaces `week/` — le Calendrier de semaine et la journée de présence, partagés par l'API et l'app —, `api/`, et `app/`, dont les dépendances Expo SDK 58 sont posées par `npx expo install`)
- runtime + version : node 24 (le runtime des Neon Functions) — source unique : `devEngines.runtime` du `package.json` racine (`^24.3.0`), que npm fait respecter sur le poste et que `actions/setup-node` lit en CI (`node-version-file: package.json`) ; EAS Build ne la lit pas (son image Android porte Node 22 — docs.expo.dev/build-reference/infrastructure, « Android server images », lu le 2026-11-19) : le champ `node` de chaque profil d'`app/eas.json` en est une copie en version exacte, que `app/eas.test.ts` garde alignée sur `devEngines.runtime`

## Commandes du projet
Lues par `cycle-pr`, `execution-qa` et la génération de CI. `n/a` = étape absente du projet.
- install      : npm ci                         # vérifiée le 2026-11-18, sortie 0
- test         : npm test                       # vérifiée le 2026-11-18, sortie 0 — Vitest, logique pure
- test ciblé   : npm test -- <chemin|motif>     # vérifiée le 2026-11-18, sortie 0 — motif = filtre sur le chemin du fichier
- test brut    : n/a
- test-pipeline : python -m pytest .claude/tests -p no:cacheprovider   # vérifiée le 2026-12-09, sortie 0 (pytest 8.3.4, PyYAML 6.0.3) — tests des skills, règles, rôles et scripts de la pipeline ; demande pytest et PyYAML dans le Python qui la lance, installés sur le poste (PyYAML 6.0.3) ; en CI par `pipx run --spec pytest==8.3.4 --with pyyaml==6.0.3`, le runner n'ayant pas pytest et l'environnement de `pipx run` que ce qu'on lui nomme (forme vérifiée sur le poste le 2026-12-09, pipx 1.17.10, sortie 0 ; sans `--with`, collecte en échec sur `import yaml`) ; pins tenus à la main, aucun bot ne suit une version écrite dans un `run:`
- lint         : npm run lint                   # vérifiée le 2026-11-18, sortie 0 — ESLint
- format       : npm run format                 # vérifiée le 2026-11-18, sortie 0 — Prettier, écrit
- format:check : npm run format:check           # vérifiée le 2026-11-18, sortie 0 — Prettier, vérifie sans écrire
- typecheck    : npm run typecheck              # vérifiée le 2026-11-18, sortie 0 — `tsc --noEmit` de chaque workspace
- audit        : npm audit --audit-level=high   # vérifiée le 2026-11-18, sortie 0
- deploy       : npm run deploy -w api -- --branch preprod   # vérifiée le 2026-11-27 (avec `--yes`), sortie 0, quand le script passait encore `--env .env.local` ; sans lui, vérifiée le 2026-12-06 sur `preprod` (`--yes`), sortie 0 — l'option est facultative et ne sert qu'à un `neon.ts` qui lit l'environnement (`neon deploy --help`, CLI `neon` 9.9.2) — `neon deploy` de la Function ; `--branch main` pour la production. Par la CI, `.github/workflows/deploiement.yml` : un push sur `main` à la CI verte déploie sur la branche Neon `preprod` (la pré-prod), un tag `v*` posé sur un commit de `main` à la CI verte sur la branche Neon `main` (la production), clé d'API Neon tirée du secret `NEON_API_KEY` du dépôt ; aucun jeton n'entre en CI : la Function n'en porte aucun, la base ne garde que l'empreinte du jeton de chaque utilisateur (ligne `jeton`). À la main, en secours : la même commande, depuis le poste.
- migrer       : npm run migrer -w api -- <fichier.sql> --branch preprod   # vérifiée le 2026-12-06 sur `preprod` (`0002_utilisateurs.sql`), sortie 0, `presence` 11 lignes avant et après ; refus d'une commande fautive vérifié le même jour, sortie 1 sans connexion — applique un fichier de `api/sql/` à une branche Neon en une seule transaction (`api/scripts/migrer.ts`), `--branch main` pour la production, avec le relevé de `presence` avant et après ; `--param clé=valeur` (répétable) pose un réglage que le fichier lit, `clé=env:VAR` en lit la valeur dans l'environnement, `api/.env.local` chargé s'il existe ; ordre de mise en service de `0002` : `README.md`, « Mise en service de plusieurs utilisateurs »
- jeton        : npm run jeton -w api -- creer <nom> --branch preprod   # vérifiée le 2026-12-06 sur `preprod` (`creer <nom>`, `tourner <nom>`), sortie 0 ; refus d'une commande fautive vérifié le même jour, sortie 1 sans connexion — crée l'utilisateur nommé sur une branche Neon et affiche son jeton une seule fois (`api/scripts/jeton.ts`) ; `tourner <nom>` remplace le jeton d'un utilisateur existant ; `--branch main` pour la production. La base ne garde que l'empreinte du jeton (ADR-0001, « Décision », point 3) ; procédure de rotation : `README.md`, « Tourner un jeton »
- icons        : npm run icons -w app           # vérifiée le 2026-11-19, sortie 0 — exporte les trois PNG de l'icône (application, premier plan et couche monochrome de l'icône adaptative) depuis `app/assets/icon.svg` ; Node 24 exécute le TypeScript du script tel quel
- build        : n/a                            # l'APK se construit par EAS Build (cloud), hors CI, à une release seulement ; aucun build EAS en développement
- run local    : npm run android -w app         # vérifiée le 2026-11-25 depuis `E:\bm` — `expo run:android` : construit sur le poste le build de développement (`expo-dev-client`, Gradle), l'installe sur l'émulateur d'Android Studio, démarré avant, puis démarre Metro ; l'app et son widget y tournent (arrêt visuel du mainteneur). Build déjà installé et sans changement natif : `npm run start -w app` relance Metro seul (vérifiée le même jour). Deux exigences : (1) sous Windows, des chemins courts — le C++ généré des bibliothèques natives donne des chemins d'objets qui reprennent deux fois la racine du dépôt, au-delà des limites de Windows (260 caractères pour un fichier, 248 pour un dossier) : le plugin `app/plugins/with-cmake-object-path-max.ts` les fait raccourcir par CMake ; mesuré le 2026-11-25 : sans lui, échec depuis un worktree de `.claude/worktrees/` (racine de 60 caractères) comme depuis `E:\bm` (5 caractères), avec lui, build abouti depuis `E:\bm`, et depuis la racine de 60 caractères d'un worktree (mesuré le 2026-11-25 : `expo prebuild`, puis `gradlew app:assembleDebug` sur l'ABI de l'émulateur, `x86_64`, comme `expo run:android` ; 2 min 21 s, un avertissement de CMake sur un objet de `@react-native-community/datetimepicker`, sans échec) ; mais pas depuis 69 : relevé le 2026-11-30 par la session de #33 (son bilan du 2026-12-01, « Frictions »), plugin en place, `npm run android -w app` échoue depuis la racine de 69 caractères d'un worktree, un chemin de CMake dépassant 260 caractères — la limite tombe entre 60 et 69 caractères de racine, non mesurée plus finement, et la longueur du nom du worktree en décide, le préfixe `E:\Projets\Badge Mie\.claude\worktrees\` en prenant 39. Contournement relevé ce jour-là : construire et installer depuis un lecteur `subst` du worktree, par `node_modules\.bin\expo.cmd run:android` lancé dans le dossier `app` du lecteur (`npm run android -w app` y échoue, npm n'y trouvant pas les workspaces), arrêter le Metro qu'il démarre, puis relancer Metro depuis le worktree lui-même (`npm run start -w app`) — un Metro lancé sur le lecteur `subst` ne résout pas le paquet de workspace `@badge-mie/week` ; (2) `JAVA_HOME` vers un JDK 17 ou plus (le plugin Gradle de React Native aligne chaque module sur Java 17, `JdkConfiguratorUtils.kt` ; sans `JAVA_HOME`, `gradlew` s'arrête), sur le poste celui d'Android Studio (`jbr`), posé pour la commande seule

## Qualité
- seuil de couverture : aucun
- règles sensibles à la plateforme (poste Windows, CI Linux) : fins de ligne forcées en LF par `.gitattributes` (`core.autocrlf` du poste ferait rougir `format:check`) ; un fichier écrit par Python sous Windows sort en CRLF sans `newline="\n"` ; la suite Vitest épingle `TZ` sur `Pacific/Honolulu` (UTC−10, sans heure d'été) pour qu'un calcul de date fait en heure locale rougisse partout ; sous Git Bash, un préfixe `TZ=… node` n'est pas pris en compte par Node
- gates bloquants en CI : audit, lint, format:check, typecheck, test, test-pipeline
- services requis en CI : aucun

## Périmètre
- domaines (nom métier → chemin) — servent aussi de thèmes/milestones à `triage` :
  - Pointage : `app/` — l'écran de la semaine, le bouton de pointage, l'édition d'une heure, la file hors ligne, le widget d'écran d'accueil
  - Données : `api/`, `week/`, `neon.ts`, schéma SQL — la Neon Function, les jetons, les tables `utilisateur` et `presence`, le Calendrier de semaine
- zones sensibles (arrêt humain — cadence dans `.claude/rules/contraintes.md`) : écrans à valider visuellement
- hors périmètre : iOS, version web, publication sur un store, authentification (comptes, connexion), pointage automatique par géorepérage
- surfaces exposées — ce que la QA a le droit de vérifier :
  interface mobile Android, API HTTP, persistance
- surfaces visibles par un utilisateur : interface mobile Android

## Langue
- skills / issues / PRD / descriptions : français
- identifiants du code : anglais
- commentaires / docstrings / noms de tests : français
- préfixe conventional commit : anglais (feat/fix/chore/docs/refactor)

## Mapping labels (rôle canonique → label GitHub)
- bug → `bug`
- enhancement → `enhancement`
- needs-triage → `needs-triage`
- needs-info → `needs-info`
- needs-interrogation → `needs-interrogation`
- ready-for-agent → `ready-for-agent`
- ready-for-human → `ready-for-human`
- wontfix → `wontfix`
- qa-plan → `qa-plan`
- qa-finding → `qa-finding`
- prd → `prd`   # label de nature (document parent) — hors machine à états, ni rôle d'état ni thème
- documentation → `documentation`   # label de nature (PR `docs(…)` sans issue liée) — hors machine à états

**Métadonnées d'une PR** — posées à l'Étape 2 de `cycle-pr`, vérifiées à l'Étape 5, corrigées
avant la sortie du draft si elles dévient. Toute PR qui n'est pas l'œuvre d'un bot porte :
- **assignee** : son auteur ;
- **un** label de catégorie : celui de l'issue qu'elle ferme ; sans issue, dérivé du type
  conventional commit — `feat` / `chore` / `refactor` / `ci` → `enhancement`, `fix` → `bug`,
  `docs` → `documentation` ;
- **le milestone** du domaine de ses fichiers (section « Périmètre »).

## Skills du projet
- Maison (copiés du boilerplate) : `init-projet`, `vers-prd`, `vers-issues`, `triage`, `interroge-moi`,
  `cycle-pr`, `contradiction`, `repercussions`, `pr-paralleles`, `plan-qa`, `execution-qa`,
  `bug-vers-issue`, `audit-spec-ui`, `schema-architecture`
- Socle embarqué : `ponytail`, `ponytail-review`, `ponytail-audit`, `ponytail-debt`, `ponytail-gain`,
  `ponytail-help`, `task-observer`
- Publics Expo (`expo/skills`, MIT, commit `dfdebcc6`) : `expo-overview`, `expo-data-fetching`,
  `expo-project-structure`, `expo-native-ui` — `expo-overview` aiguille aussi vers des skills
  `expo-*` / `eas-*` non installés : les ajouter ici au besoin
- Repris du projet Portfolio (MIT) : `emil-design-eng`, `prototype`
- Écartés : `claude-code-setup` — plugin non installé, repli sur la recherche directe du dépôt
  officiel `expo/skills` ; relancer `init-projet` une fois le plugin installé complétera la liste.
  Skills Neon — déjà fournis par le plugin Neon de la session, pas de copie dans le dépôt.
