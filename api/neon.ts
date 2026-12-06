/**
 * Politique Neon de l'API : la Function `api`, lue par `neon deploy` au déploiement, jamais
 * importée par le code qui tourne.
 *
 * Déployer : la CI (`.github/workflows/deploiement.yml`) déploie sur la branche Neon `preprod`, la
 * pré-prod, à chaque push sur `main` dont la CI est verte, et sur la branche Neon `main`, la
 * production, à chaque tag `v*` posé sur un commit de `main` à la CI verte. À la main, en secours :
 * `npm run deploy -w api -- --branch preprod` (ou `--branch main`).
 *
 * La Function ne porte aucun jeton : chaque utilisateur a le sien, dont la table `utilisateur` ne
 * garde que l'empreinte (ADR-0001, « Décision », point 3). Elle ne lit que `DATABASE_URL`, que
 * Neon lui injecte (`src/index.ts`).
 */

import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  functions: {
    api: {
      name: "Badge Mie API",
      source: "src/index.ts",
    },
  },
});
