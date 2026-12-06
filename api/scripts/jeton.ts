/**
 * Émet le jeton d'un utilisateur sur une branche Neon (ADR-0001, « Décision », point 3) :
 *
 *   npm run jeton -w api -- creer <nom> --branch <branche>
 *   npm run jeton -w api -- tourner <nom> --branch <branche>
 *
 * `creer` ajoute l'utilisateur nommé ; `tourner` remplace le jeton d'un utilisateur existant :
 * l'ancien est refusé (401) dès la requête suivante, et ses pointages, rattachés à son identifiant,
 * restent. Le jeton, 32 octets aléatoires en base64url (43 caractères), s'affiche une seule fois,
 * seul sur la sortie standard, après l'écriture réussie. La base n'en garde que l'empreinte
 * SHA-256, celle que cherche la garde de l'API ({@link tokenFingerprint}) ; ni le jeton ni son
 * empreinte n'entrent dans le texte d'une requête.
 *
 * Créer un nom déjà pris, ou tourner un nom inconnu, sort en erreur sans rien écrire ni afficher
 * de jeton ; une commande fautive, avant toute connexion.
 *
 * Lancé par npm, Node 24 exécute le TypeScript tel quel. Importé, le module ne fait rien.
 */

import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import type { Client } from "pg";
import { tokenFingerprint } from "../src/app.ts";
import { parseBranchCommand, run, usageError } from "./commande.ts";
import { withBranchClient } from "./connexion.ts";

const USAGE =
  "usage : npm run jeton -w api -- creer|tourner <nom> --branch <branche>";

/** La taille d'un jeton, en octets aléatoires : 43 caractères en base64url. */
const TOKEN_BYTES = 32;

/** Le code de Postgres d'une violation d'unicité (`unique_violation`). */
const UNIQUE_VIOLATION = "23505";

/**
 * Écrit l'empreinte du jeton d'un utilisateur nommé, en une seule requête, ou lève sans rien
 * écrire quand l'action ne s'applique pas à ce nom.
 */
type Write = (
  client: Client,
  name: string,
  fingerprint: Buffer,
) => Promise<void>;

/** Les actions de la commande, par nom ; ajouter une action, c'est ajouter une entrée. */
const WRITES = new Map<string, Write>([
  [
    "creer",
    // `nom` est unique : un nom déjà pris fait rejeter l'insertion, et rien n'est écrit.
    async (client, name, fingerprint) => {
      try {
        await client.query(
          "insert into utilisateur (nom, empreinte) values ($1, $2)",
          [name, fingerprint],
        );
      } catch (error) {
        if (
          error instanceof Error &&
          "code" in error &&
          error.code === UNIQUE_VIOLATION
        ) {
          throw new Error(`nom déjà pris : ${name}`, { cause: error });
        }
        throw error;
      }
    },
  ],
  [
    "tourner",
    // Seule la ligne de `utilisateur` change ; `presence` la désigne par son identifiant.
    async (client, name, fingerprint) => {
      const { rowCount } = await client.query(
        "update utilisateur set empreinte = $2 where nom = $1",
        [name, fingerprint],
      );
      if (rowCount !== 1) throw new Error(`utilisateur inconnu : ${name}`);
    },
  ],
]);

/**
 * Lit la ligne de commande : l'action, le nom, la branche. Toute forme fautive lève avant que
 * rien ne soit connecté.
 *
 * @throws {Error} si l'action n'est pas `creer` ou `tourner`, si le nom n'est pas seul, est vide
 *   ou a une espace au bord (il ne se retrouverait pas tel qu'on le retape), ou si `--branch` est
 *   fautif.
 */
function parseCommand(args: string[]) {
  const { positionals, branch } = parseBranchCommand(USAGE, () =>
    parseArgs({
      args,
      allowPositionals: true,
      options: { branch: { type: "string" } },
    }),
  );
  const [action = "", name = ""] = positionals;
  const write = WRITES.get(action);
  if (positionals.length !== 2 || write === undefined) {
    throw usageError(USAGE, "action et nom attendus : creer|tourner <nom>");
  }
  if (name === "" || name !== name.trim()) {
    throw usageError(USAGE, "nom attendu : non vide, sans espace au bord");
  }
  return { write, name, branch };
}

/**
 * Émet un jeton neuf pour l'utilisateur nommé, sur la branche nommée, puis l'affiche.
 *
 * @param args - Les arguments après le nom du script.
 * @throws {Error} sur une commande fautive, sans connexion ; sur un nom déjà pris ou inconnu, un
 *   échec de la CLI `neon` ou de la base, sans jeton affiché.
 */
export async function main(args: string[]): Promise<void> {
  const { write, name, branch } = parseCommand(args);
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  await withBranchClient(branch, (client) =>
    write(client, name, tokenFingerprint(token)),
  );
  console.log(token);
}

if (import.meta.main) run(main);
