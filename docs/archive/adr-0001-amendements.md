# Archive — amendements de l'ADR-0001 (Badge Mie)

> **Non normatif.** Ce fichier garde le raisonnement des amendements de
> `docs/adr/0001-stack-et-architecture.md`. Rien ne s'y décide : l'ADR fait foi.

## Action 6 — le moyen de vérification des versions

**Date :** 2026-11-19 · **Décideur :** le mainteneur · **Session :** `cycle-pr`, PR #7 (lot 2 de #3)

- **Contradiction.**
  - Avant : « Vérifier par context7, au moment de coder, les versions et l'API… ».
  - Ce qui s'est passé : le quota mensuel de context7 était épuisé (relevé le 2026-11-18 par
    `vers-prd`, puis le 2026-11-19 pendant le lot 2). La vérification s'est donc faite à la
    documentation officielle.
  - Ce que demandait le brief de #3 : cocher l'action au merge du lot 2. La cocher telle quelle
    aurait affirmé une vérification par context7 qui n'a pas eu lieu.
- **Options.**
  - (1a) Laisser l'action ouverte jusqu'au retour du quota.
  - (1b) La cocher avec une note sur le moyen utilisé. Écartée, parce que le texte fixait le
    moyen.
  - (2) Amender le moyen.
- **Retenu : (2).** L'intention de l'action est de ne pas coder de mémoire, et la documentation
  officielle la remplit autant que context7. Sources de la vérification :
  - Expo SDK 58, EAS Build et `expo-secure-store` : docs.expo.dev, le 2026-11-19 (Notes de la
    PR #7) ;
  - Neon Functions : la doc Neon, au lot 1 (PR #5) ;
  - le sélecteur d'heure : le README de `@react-native-community/datetimepicker`, relu à
    l'interrogatoire du PRD #1.
- **§§ répercutés :** aucun, la cascade a été mesurée à zéro.
  - `docs/` : seule l'archive du PRD #1 nomme context7, et elle n'est pas normative.
  - PRD #1 (« Dépendances côté client ») : il renvoie à l'ADR sans nommer le moyen.
  - Issue #3 : son critère « action 6 » est soldé par ce commit.
  - `CLAUDE.md` et `pipeline.config.md` : rien à changer.

## Décision (point 1) et Propositions UX — l'appui maintenu et le widget

**Date :** 2026-11-19 · **Décideur :** le mainteneur · **Session :** `vers-issues` (appui maintenu
et widget Android)

- **Contradictions.**
  - Propositions UX. Avant : « "Annuler" pendant quelques secondes après un pointage (barre en
    bas), plutôt qu'une confirmation avant ». Décision : dans l'app, le pointage se déclenche par
    un appui maintenu, pour éviter les pointages accidentels.
  - Décision, point 1. Avant : « Pendant le développement, l'application tourne sur le téléphone
    via Expo Go. » Décision : l'application propose un widget d'écran d'accueil, dont le code
    natif ne tourne pas dans Expo Go (docs.expo.dev, page `expo-widgets`, lue le 2026-11-19 :
    « This library is not available in the Expo Go app »).
- **Options.**
  - Appui maintenu : (1a) garder le toucher et « Annuler » seuls ; (1b) allonger ou rendre plus
    visible « Annuler » ; (2) amender.
  - Widget : (1a) renoncer au widget ; (1b) garder Expo Go et isoler le widget, vérifié seulement
    sur l'APK, au prix d'un build cloud par essai ; (2) passer sur un build de développement.
- **Retenu : (2) pour les deux.**
  - L'appui maintenu reste un seul geste. « Annuler » est gardé, parce qu'un appui voulu peut
    porter une heure fausse. Le mainteneur a retenu environ 1,5 s plutôt que les 2 s d'abord
    évoquées : 2 s font un geste lent, répété deux fois par jour.
  - Un widget ne reçoit pas d'appui maintenu : RemoteViews et Glance n'exposent que le clic, et
    l'appui long sur un widget appartient au lanceur (developer.android.com, lu le 2026-11-19).
    RemoteCompose, en alpha (1.0.0-alpha24), ne documente pas cet usage dans un widget. Le widget
    pointe donc par deux touchers ; le rendu de l'état armé se décide à l'interrogatoire de son
    issue.
  - Le point 1 est amendé en place plutôt que remplacé par un nouvel ADR : Expo n'est pas
    remplacé, seul le mode de développement change. Le choix de la bibliothèque du widget fera
    l'objet de l'ADR-0002, dans la PR du widget.
- **§§ répercutés :** aucun autre dans les documents ; le § Contexte (« en un geste ») reste vrai.
  - À propager aux issues après le merge : #1 (stories 20 et 55) et #12 (observations du
    pointage).
  - La commande `run local` de `pipeline.config.md` change avec le widget, pas avec cet
    amendement.

## Propositions UX — l'appui maintenu ramené à environ 1 s

**Date :** 2026-11-19 · **Décideur :** le mainteneur · **Session :** `cycle-pr`, PR #16 (#14)

- **Contradiction.**
  - Avant : « Dans l'app, un appui maintenu déclenche le pointage : environ 1,5 s […] ».
  - Décision : à l'arrêt visuel de l'appui maintenu (PR #16), le mainteneur a demandé une durée
    d'appui de 1 s.
- **Options.**
  - (1a) Garder 1,5 s.
  - (1b) Déplacer l'effet : remplir la jauge en 1 s et ne pointer qu'à 1,5 s, ou rendre la durée
    réglable. Écartée : la première ment à l'œil, la seconde fait un écran de réglages, hors
    périmètre du PRD #1.
  - (2) Amender la durée.
- **Retenu : (2).** Vu en main sur le téléphone, 1,5 s est plus long que nécessaire pour un
  geste répété deux fois par jour ; 1 s garde l'appui délibéré qui évite le pointage accidentel.
- **§§ répercutés :** aucun autre dans les documents.
  - Issue #14 (point 4, critère « Appui maintenu », décision du 2026-11-19) : amendée par la
    session PR de #14.
  - Code : `HOLD_MS` de `app/src/hold.ts`, dans la PR #16.

## Contexte, Décision (points 5 et 6) et Propositions UX — la semaine de 7 jours, les fériés et les congés

**Date :** 2026-11-20 · **Décideur :** le mainteneur · **Session :** dialogue hors cycle (semaine
de 7 jours, fériés et congés)

- **Contradiction.**
  - Avant : « une heure d'arrivée et une heure de départ par jour ouvré, du lundi au vendredi »
    (Contexte) ; « `GET /semaines/:lundi` rend les 5 jours de la semaine » (Décision, point 6) ;
    « Elle affiche les 5 jours en cartes » (Propositions UX).
  - Décision : afficher les 7 jours. Le samedi et le dimanche sont grisés mais pointables, parce
    qu'il arrive de travailler le week-end. Les jours fériés français sont grisés et comptent
    8 h quand ils tombent en semaine. Des jours de congé se posent dans un calendrier et
    comptent 8 h.
- **Options.**
  - (1a) Garder la semaine de 5 jours et le refus du week-end.
  - (1b) Garder 5 lignes et montrer le week-end sur un écran à part. Écartée : plus lourd que la
    demande, et le pointage du week-end resterait hors de l'écran principal.
  - (2) Amender.
- **Retenu : (2).**
  - Amendé en place plutôt que par un nouvel ADR : la stack, la sécurité et le hors ligne ne
    changent pas, seuls la semaine et le modèle de données s'étendent. Le numéro ADR-0002 reste
    réservé à la bibliothèque du widget.
  - Les congés tiennent dans une colonne `conge` de `presence` plutôt que dans une table : l'ADR
    garde une table et deux routes, et la file hors ligne rejoue le même `PUT`.
  - Les fériés se calculent dans `week/`, sans réseau ni stockage : ils se déduisent de la date
    (dates fixes et dates liées à Pâques). Candidats relevés le 2026-11-20 sur le registre npm :
    `@socialgouv/jours-feries` 2.0.0, sans dépendance, inchangé depuis 2022 ; `date-holidays`
    3.39.2, mondial, quatre dépendances. Le choix se fait dans l'issue.
  - Un congé ou un férié tombé un samedi ou un dimanche compte 0 h, comme le week-end :
    hypothèse retenue le 2026-11-20, à confirmer à l'interrogatoire de l'issue des congés.
- **§§ répercutés :** Contexte (deux passages), Décision points 5 et 6, Propositions UX (deux
  passages et un point ajouté).
  - Documents : rien d'autre. `docs/`, `CLAUDE.md`, `CONTRIBUTING.md` et `pipeline.config.md`
    parcourus : aucun autre « 5 jours » ni « lundi au vendredi ».
  - À propager aux issues après le merge : #1 (semaine de 5 jours, story 15, refus du week-end,
    hors périmètre « Pointage le week-end »), #20 (critère « Week-end »), #8 et #12 (cinq
    cartes, bouton désactivé le week-end).
  - Code devenu faux, traité par les issues à venir : le refus 400 du week-end dans l'API,
    l'action `weekend` du bouton.

## Décision (point 5) — la journée de 8 h 30 et le férié pointé

**Date :** 2026-11-23 · **Décideur :** le mainteneur · **Session :** dialogue hors cycle (objectif
journalier de 8 h 30)

- **Contradiction.**
  - Avant : « Un jour férié ou de congé qui tombe du lundi au vendredi compte 8 h ; un samedi ou
    un dimanche ne compte rien, même férié ou en congé. »
  - Décision : « Un jour fait bien 8h30 » ; « par défaut, un jour férié vaille 8h30, mais si
    jamais on met un badge, alors on le compte comme un jour normal » ; « si jamais les jours
    fériés tombent sur un week-end… ils ne valent pas 8h30 ».
- **Options.**
  - (1a) Garder le crédit de 8 h, et afficher l'objectif de 8 h 30 seulement à l'écran. Écartée :
    une semaine de congé afficherait 40 h 00 sur un objectif de 42 h 30.
  - (1b) Déplacer la durée de la journée hors de l'ADR, dans une constante du code. Écartée : le
    crédit des fériés et des congés est déjà une règle de l'ADR, la valeur doit y être juste.
  - (2) Amender.
- **Retenu : (2).**
  - Une journée de travail fait 8 h 30 ; l'objectif de la semaine est de 42 h 30 (8 h 30 × 5).
  - Un férié ou un congé du lundi au vendredi sans pointage compte 8 h 30 ; pointé, il compte ses
    heures réelles, comme un jour normal. Cela tranche deux questions ouvertes : le férié
    travaillé et pointé (#25), le congé pointé (#26).
  - Le week-end ne reçoit aucun crédit, même férié ou en congé : l'hypothèse du 2026-11-20 est
    confirmée par le mainteneur (#26).
  - Le seuil de 8 h 30 sert aussi à l'écran (objectif de la semaine, couleur de la durée d'un
    jour) : c'est l'objet d'une issue à venir, pas de l'ADR.
- **§§ répercutés :** aucun autre dans les documents.
  - `docs/`, `README.md`, `CLAUDE.md`, `CONTRIBUTING.md` et `pipeline.config.md` parcourus : le
    seul « 8 h » est celui du point 5. Le § Contexte (« ne sont pas travaillés, mais restent
    pointables ») reste vrai.
  - Issues amendées le 2026-11-23 par la session qui a décidé : #1 (story 8, § Solution,
    § Cadre, module « Calendrier de semaine »), #25 et #26.
  - Code devenu faux, traité par #25 et #26, pas encore livrées : aucun crédit n'est codé à ce
    jour.

## Propositions UX — l'appui maintenu ramené à environ 0,5 s

**Date :** 2026-11-23 · **Décideur :** le mainteneur · **Session :** `cycle-pr`, voie courte (sans
issue)

- **Contradiction.**
  - Avant : « Dans l'app, un appui maintenu déclenche le pointage : environ 1 s […] ».
  - Décision : à l'usage, la seconde d'appui paraît longue ; le mainteneur a demandé de diviser
    le temps par deux, soit environ 0,5 s. La progression démarre dès le début de l'appui, sans
    délai caché : c'est bien la durée qui paraît longue.
- **Options.**
  - (1a) Garder 1 s.
  - (1b) Déplacer l'effet : remplir la jauge en 0,5 s et ne pointer qu'à 1 s. Écartée pour la
    même raison qu'au 2026-11-19 : elle ment à l'œil.
  - (2) Amender la durée.
- **Retenu : (2).** Le pointage accidentel reste couvert par « Annuler », visible quelques
  secondes après chaque pointage. Le retour en arrière reste trois fois plus rapide que le
  remplissage.
- **§§ répercutés :** aucun autre dans les documents normatifs ; `README.md` (descriptif)
  suit.
  - Documents : `docs/`, `README.md`, `CLAUDE.md`, `CONTRIBUTING.md` et `pipeline.config.md`
    parcourus : seul `README.md` (« Ce que fait l'application », « environ une seconde ») citait
    la durée, répercuté dans la même PR. Le widget (deux touchers) n'est pas concerné.
  - Issue #12 (C18 et trois observations « environ 1 s ») : amendée par la session de la PR.
  - Code : `HOLD_MS` de `app/src/hold.ts`, dans la même PR.

## Contexte et Décision (point 1) — le build local du widget, aucun build EAS en développement

**Date :** 2026-11-24 · **Décideur :** le mainteneur · **Session :** `pr-paralleles` (préparation
de la vague autour de #20)

- **Contradictions.**
  - Décision, point 1. Avant : « Le widget d'écran d'accueil en embarque : dès qu'il entre, le
    développement passe sur un build de développement (`expo-dev-client`), construit lui aussi par
    EAS Build. » Décision : pendant le développement, aucun APK et rien de consommé chez Expo ;
    l'APK se construit seulement à une release.
  - Contexte. Avant : « Aucune boîte à outils Android n'est installée sur le poste (Windows). »
    Constat : Android Studio 2025.2.3 y est installé, avec son JDK 21, le SDK (plateformes 28 à
    36.1) et deux émulateurs (relevé le 2026-11-24).
- **Options.**
  - (1a) garder EAS pour le build de développement du widget, la règle valant pour les autres
    issues ;
  - (1b) garder la règle hors de l'ADR : le point 1 imposerait toujours EAS au widget ;
  - (2) amender : build de développement local, sur l'émulateur.
- **Retenu : (2).**
  - Le widget est du code natif qu'Expo Go ne charge pas : il faut un build natif pour le voir, et
    le mainteneur l'accepte pour ce seul sujet.
  - `npx expo run:android` compile l'app avec le SDK Android du poste, l'installe sur l'émulateur
    et lance Metro ; un build local se fait sans compte Expo (« No Expo account is required »), et
    Metro recharge ensuite le JavaScript sans recompiler (docs.expo.dev, pages « Local app
    development » et « Create a development build », lues le 2026-11-24).
  - Ce build reste un APK de debug, qui ne quitte pas le poste ; l'APK de release passe toujours
    par EAS Build.
  - Le point 1 est amendé en place : Expo n'est pas remplacé, seul le lieu du build de
    développement change.
- **§§ répercutés :** § Contexte (la boîte à outils Android du poste). Hors documents :
  `README.md` (§ Architecture) et la ligne `build` de `pipeline.config.md`.
  - Laissés tels quels, vrais pour l'APK de release : § Options étudiées (A), § Analyse des
    compromis, § Conséquences (« Deux comptes à tenir : Neon et Expo »).
  - À propager à #20 après le merge : le build de développement par EAS et le profil
    `development` d'`app/eas.json`.
  - La commande `run local` de `pipeline.config.md` change avec le widget, dans #20.

## Contexte, Décision (points 3, 5 et 6) et Conséquences — plusieurs utilisateurs, un jeton chacun

**Date :** 2026-12-04 · **Décideur :** le mainteneur · **Session :** `vers-issues` (plusieurs
utilisateurs)

- **Contradiction.**
  - Avant : « Mono-utilisateur, sans authentification : ni compte, ni écran de connexion. »
    (§ Contexte) ; « Plusieurs utilisateurs : il faudrait alors une vraie authentification, et le
    jeton fixe ne suffirait plus. » (§ Conséquences, « À revoir si le besoin change ») ; « Une
    journée de travail fait 8 h 30, et l'objectif de la semaine est de 42 h 30 (8 h 30 × 5). »
    (§ Décision, point 5).
  - Décision : l'application sert plusieurs personnes. Sans revoir l'authentification, un jeton
    différent donne des données différentes, et la base est migrée en conséquence. Un jeton
    inconnu est refusé. La durée de la journée devient un réglage de chaque utilisateur, changé
    dans un écran Réglages de l'app ; l'objectif de la semaine reste cinq journées.
- **Options.**
  - (1a) Rester à un seul utilisateur. Écartée : c'est le besoin.
  - (1b) Une instance par personne (une branche Neon et une Function chacune, chacune son
    jeton) : l'ADR resterait vrai instance par instance, sans migration. Écartée : une instance à
    tenir par personne, l'adresse de l'API à saisir en plus du jeton, et rien pour régler la
    journée.
  - (2) Amender.
- **Retenu : (2).**
  - Un jeton par utilisateur, émis par le mainteneur avec un script ; la base n'en garde que
    l'empreinte SHA-256 ; un jeton inconnu rend 401 et ne crée jamais d'utilisateur. Le risque
    d'un jeton qui fuit reste celui de l'ADR, borné aux données de son utilisateur.
  - `presence` est clée par (utilisateur, jour) ; une table `utilisateur` porte l'empreinte et la
    journée. La migration rattache les données existantes à un premier utilisateur dont le jeton
    est le jeton actuel : le téléphone en service n'a rien à ressaisir.
  - La journée (8 h 30 par défaut) est un réglage de chaque utilisateur, gardé en base avec lui,
    lu et écrit par `GET` et `PUT /reglages`. L'objectif de la semaine vaut toujours cinq
    journées. Écartés par le mainteneur : deux valeurs indépendantes, ou la journée multipliée
    par un nombre de jours travaillés ; un réglage fixé à l'émission du jeton, sans écran.
  - Amendé en place, et non par un nouvel ADR : la décision change des §§, pas l'architecture
    entière, comme les amendements précédents.
- **§§ répercutés.**
  - ADR-0001 : en-tête (« Décideur »), § Contexte, § Décision (points 3, 5 et 6), § Options
    étudiées (Accès aux données, A ; Comportement hors ligne), § Analyse des compromis,
    § Conséquences.
  - `pipeline.config.md` : portée de l'ADR-0001, domaine Données, hors périmètre.
  - Parcourus sans changement : ADR-0002 (le widget lit le jeton dans `expo-secure-store`,
    toujours vrai), `CLAUDE.md`, `CONTRIBUTING.md`. Le `README` décrit l'app livrée : il change
    avec les PR qui livrent la fonctionnalité.
  - À propager aux issues après le merge : #1 (§ Solution, story 8, modèle de données, § Hors
    périmètre), #26 (migration de `conge`, crédit lu dans `WORKDAY_MINUTES`), #8 et #12 (schéma
    décrit par C4).
  - Code devenu faux, traité par les issues à venir : la garde du jeton unique (`JETON_API`), la
    clé de `presence`, `WORKDAY_MINUTES` et `WEEK_TARGET_MINUTES` dans `week/`, le cache local et
    la File d'envoi de l'app, qui ne sont pas séparés par jeton.
