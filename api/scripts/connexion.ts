/**
 * L'adresse de connexion d'une branche Neon du projet, pour les scripts que le mainteneur lance
 * depuis le poste (`migrer.ts`). Elle porte le mot de passe : aucune erreur ne la recopie.
 */

import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { withVerifiedTls } from "../src/neon-repository.ts";

/** Le projet Neon de Badge Mie, le même que celui du script `deploy`. */
const PROJECT_ID = "odd-dust-57204582";

/**
 * Demande à la CLI `neon` (devDependency d'`api/`) l'adresse de la branche, par
 * `neon connection-string <branche> --project-id <projet>`, puis la passe en `sslmode=verify-full`.
 *
 * La CLI est lancée par le Node courant, sur son point d'entrée JavaScript : ni le `PATH` ni le
 * `neon.cmd` de Windows, qu'un lancement sans shell ne sait pas exécuter. Sa sortie d'erreur passe
 * telle quelle au terminal (connexion à Neon expirée, branche inconnue) ; sa sortie standard, la
 * seule à porter l'adresse, n'entre dans aucun message d'erreur.
 *
 * @param branch - Le nom ou l'identifiant de la branche Neon (`preprod`, `main`).
 * @returns L'adresse directe de la branche, non poolée, en `sslmode=verify-full`.
 * @throws {Error} si la CLI échoue, ou si sa sortie n'est pas une URL (`withVerifiedTls`).
 */
export function branchConnectionString(branch: string): string {
  const cli = fileURLToPath(import.meta.resolve("neon/cli"));
  const output = execFileSync(
    process.execPath,
    [cli, "connection-string", branch, "--project-id", PROJECT_ID],
    { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
  );
  return withVerifiedTls(output.trim());
}
