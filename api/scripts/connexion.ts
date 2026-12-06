/**
 * La connexion à une branche Neon du projet, pour les scripts que le mainteneur lance depuis le
 * poste (`migrer.ts`, `jeton.ts`). Son adresse porte le mot de passe : aucune erreur ne la
 * recopie.
 */

import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { withVerifiedTls } from "../src/neon-repository.ts";

/** Le projet Neon de Badge Mie, le même que celui du script `deploy`. */
const PROJECT_ID = "odd-dust-57204582";

/**
 * Demande à la CLI `neon` (devDependency d'`api/`) l'adresse de la branche, par
 * `neon connection-string <branche> --project-id <projet>`, puis la passe en `sslmode=verify-full`.
 *
 * La CLI est lancée par le Node courant, sur son point d'entrée JavaScript : sans shell, Windows
 * refuse le `neon.cmd` de `node_modules/.bin` (`EINVAL`) et ne trouve pas `neon` (`ENOENT`) —
 * mesuré le 2026-12-06, Node 24.3.0. Sa sortie d'erreur passe telle quelle au terminal (connexion
 * à Neon expirée, branche inconnue). Sa sortie standard, la seule à porter l'adresse, n'entre
 * dans aucune erreur levée d'ici : l'erreur d'`execFileSync` la garde en propriété `stdout`, hors
 * de son message (mesuré le même jour), et n'est donc reprise que par son message.
 *
 * @param branch - Le nom ou l'identifiant de la branche Neon (`preprod`, `main`).
 * @returns L'adresse directe de la branche, non poolée, en `sslmode=verify-full`.
 * @throws {Error} si la CLI échoue, ou si sa sortie n'est pas une URL (`withVerifiedTls`).
 */
export function branchConnectionString(branch: string): string {
  const cli = fileURLToPath(import.meta.resolve("neon/cli"));
  let output: string;
  try {
    output = execFileSync(
      process.execPath,
      [cli, "connection-string", branch, "--project-id", PROJECT_ID],
      { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
    );
  } catch (error) {
    // eslint-disable-next-line preserve-caught-error -- la cause porterait `stdout`, donc l'adresse.
    throw new Error((error as Error).message);
  }
  return withVerifiedTls(output.trim());
}

/**
 * Ouvre une connexion `pg` à la branche, y fait `work`, puis la ferme, que `work` réussisse ou
 * non.
 *
 * @param branch - Le nom ou l'identifiant de la branche Neon.
 * @param work - Le travail à faire sur la connexion ouverte.
 * @throws {Error} si l'adresse ne s'obtient pas ({@link branchConnectionString}), si la connexion
 *   échoue, ou ce que lève `work`.
 */
export async function withBranchClient(
  branch: string,
  work: (client: Client) => Promise<void>,
): Promise<void> {
  const client = new Client({
    connectionString: branchConnectionString(branch),
  });
  await client.connect();
  try {
    await work(client);
  } finally {
    await client.end();
  }
}
