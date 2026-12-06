/**
 * Entrée de la Neon Function `api` (déclarée dans `neon.ts`) : l'application, branchée sur la base
 * `DATABASE_URL`. La Function ne porte aucun jeton : chaque utilisateur a le sien, dont la table
 * `utilisateur` ne garde que l'empreinte (ADR-0001, « Décision », point 3).
 */

import { createApp } from "./app";
import { createNeonRepository } from "./neon-repository";

/**
 * Lit une variable d'environnement obligatoire.
 *
 * @throws {Error} si elle est absente ou vide : la Function refuse alors de démarrer plutôt que
 *   de servir sans base.
 */
function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`variable d'environnement manquante : ${name}`);
  }
  return value;
}

export default createApp({
  repository: createNeonRepository(requiredEnv("DATABASE_URL")),
});
