/**
 * Applique un fichier SQL de `api/sql/` à une branche Neon, en une seule transaction :
 *
 *   npm run migrer -w api -- <fichier.sql> --branch <branche> [--param clé=valeur]…
 *
 * Le chemin du fichier se lit depuis `api/`. Chaque `--param clé=valeur` devient le réglage
 * `migration.<clé>`, local à la transaction, que le fichier lit par
 * `current_setting('migration.<clé>')` ; sa valeur passe en paramètre lié de `set_config`, jamais
 * dans le texte d'une requête, et n'est jamais affichée. La forme `clé=env:VAR` la lit dans la
 * variable d'environnement `VAR` : un secret ne passe ni par la commande ni par l'historique du
 * shell. Le script `migrer` charge `api/.env.local` s'il existe (`node --env-file-if-exists`), une
 * variable déjà présente dans l'environnement l'emportant sur le fichier. Exemple : l'en-tête de
 * `sql/0002_utilisateurs.sql`.
 *
 * Le fichier ne pose ni `begin` ni `commit` : le script l'encadre. Toute erreur annule la
 * transaction entière, et le script sort en erreur. Il affiche, avant et après le fichier, le
 * relevé de la table `presence` (voir {@link surveyPresence}).
 *
 * Lancé par npm, Node 24 exécute le TypeScript tel quel. Importé, le module ne fait rien.
 */

import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { Client } from "pg";
import { branchConnectionString } from "./connexion.ts";

/** Un réglage de la transaction : son nom complet, `migration.<clé>`, et sa valeur. */
type Setting = [name: string, value: string];

const USAGE =
  "usage : npm run migrer -w api -- <fichier.sql> --branch <branche> [--param clé=valeur]…";

/** `clé=valeur` : une clé de lettres minuscules, de chiffres et de `_`, une valeur non vide. */
const PARAM = /^([a-z_][a-z0-9_]*)=(.+)$/s;

/** Le préfixe d'une valeur à lire dans l'environnement. */
const FROM_ENV = "env:";

/** Le préfixe des réglages que pose le script, pour ne croiser aucun réglage de Postgres. */
const SETTING_PREFIX = "migration.";

/** Pose un réglage local à la transaction, nom et valeur en paramètres liés. */
const SET_CONFIG = "select set_config($1, $2, true)";

/**
 * Les colonnes de `presence`, cherchée comme la trouverait `select … from presence` : aucune
 * ligne tant que la table n'existe pas.
 */
const PRESENCE_COLUMNS = `
  select attname from pg_attribute
  where attrelid = to_regclass('presence') and attnum > 0 and not attisdropped`;

/** Une erreur d'usage : la raison, puis la forme attendue de la commande. */
function usageError(reason: string): Error {
  return new Error(`${reason}\n${USAGE}`);
}

/**
 * Lit la valeur d'un paramètre : telle quelle, ou dans l'environnement pour la forme `env:VAR`.
 *
 * @throws {Error} si la variable `VAR` est absente ou vide.
 */
function resolveValue(value: string, env: NodeJS.ProcessEnv): string {
  if (!value.startsWith(FROM_ENV)) return value;
  const name = value.slice(FROM_ENV.length);
  const resolved = env[name];
  if (!resolved) {
    throw usageError(`variable d'environnement absente ou vide : ${value}`);
  }
  return resolved;
}

/**
 * Lit les `--param clé=valeur` en réglages de la transaction. Aucun message ne recopie une
 * valeur, qui peut être un secret.
 *
 * @throws {Error} sur un paramètre mal formé, une clé répétée ou une variable `env:` absente.
 */
function parseSettings(params: string[], env: NodeJS.ProcessEnv): Setting[] {
  const settings = new Map<string, string>();
  for (const param of params) {
    const [, key, value] = PARAM.exec(param) ?? [];
    if (key === undefined || value === undefined) {
      throw usageError(
        "paramètre invalide : --param clé=valeur attendu, la clé en minuscules (a-z, 0-9, _), la valeur non vide",
      );
    }
    const name = SETTING_PREFIX + key;
    if (settings.has(name)) throw usageError(`paramètre répété : ${key}`);
    settings.set(name, resolveValue(value, env));
  }
  return [...settings];
}

/**
 * Lit la ligne de commande. Toute forme fautive lève avant que rien ne soit lu ni connecté.
 *
 * @param args - Les arguments après le nom du script.
 * @param env - L'environnement où se lisent les valeurs `env:VAR`.
 * @throws {Error} si le fichier n'est pas seul, si `--branch` manque, est vide ou commence par un
 *   tiret (la CLI `neon` le lirait en option), ou sur un paramètre fautif.
 */
function parseCommand(args: string[], env: NodeJS.ProcessEnv) {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: {
        branch: { type: "string" },
        param: { type: "string", multiple: true, default: [] },
      },
    });
  } catch (error) {
    throw usageError((error as Error).message);
  }
  const { positionals, values } = parsed;
  const [file] = positionals;
  if (positionals.length !== 1 || file === undefined) {
    throw usageError("un seul fichier SQL attendu");
  }
  const { branch } = values;
  if (!branch || branch.startsWith("-")) {
    throw usageError("branche attendue : --branch <branche>");
  }
  return { file, branch, settings: parseSettings(values.param, env) };
}

/** Rend le nombre que compte une requête `select count(*) …`, en texte (`bigint`). */
async function count(client: Client, text: string): Promise<string> {
  const { rows } = await client.query<{ count: string }>(text);
  return rows[0]!.count;
}

/**
 * Relève la table `presence` : son nombre de lignes, et celles sans utilisateur dès qu'elle a la
 * colonne `utilisateur` (`0002` et suivantes). Une migration de `presence` laisse le premier
 * inchangé, et le second nul.
 *
 * @returns Le relevé en une ligne, ou « table absente ».
 */
async function surveyPresence(client: Client): Promise<string> {
  const { rows } = await client.query<{ attname: string }>(PRESENCE_COLUMNS);
  if (rows.length === 0) return "table absente";
  const survey = [
    `${await count(client, "select count(*) from presence")} lignes`,
  ];
  if (rows.some(({ attname }) => attname === "utilisateur")) {
    const orphans = await count(
      client,
      "select count(*) from presence where utilisateur is null",
    );
    survey.push(`${orphans} sans utilisateur`);
  }
  return survey.join(", ");
}

/**
 * Applique le SQL en une transaction : `begin`, les réglages, le SQL, `commit`, le relevé de
 * `presence` affiché avant et après le SQL. Sur une erreur, `rollback`, puis l'erreur remonte ;
 * l'échec du `rollback` lui-même est tu, la transaction tombant de toute façon avec la session.
 */
async function applyInTransaction(
  client: Client,
  sql: string,
  settings: Setting[],
): Promise<void> {
  await client.query("begin");
  try {
    for (const setting of settings) await client.query(SET_CONFIG, setting);
    console.log(`presence avant : ${await surveyPresence(client)}`);
    await client.query(sql);
    console.log(`presence après : ${await surveyPresence(client)}`);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  }
}

/**
 * Lit la commande et le fichier, puis applique le fichier à la branche nommée.
 *
 * @param args - Les arguments après le nom du script.
 * @param env - L'environnement où se lisent les valeurs `env:VAR`.
 * @throws {Error} sur une commande fautive ou un fichier illisible, sans connexion ; sur un échec
 *   de la CLI `neon` ou de la base, la transaction annulée.
 */
export async function main(
  args: string[],
  env: NodeJS.ProcessEnv,
): Promise<void> {
  const { file, branch, settings } = parseCommand(args, env);
  const sql = readFileSync(file, "utf8");
  const client = new Client({
    connectionString: branchConnectionString(branch),
  });
  await client.connect();
  try {
    await applyInTransaction(client, sql, settings);
  } finally {
    await client.end();
  }
}

if (import.meta.main) {
  main(process.argv.slice(2), process.env).catch((error: unknown) => {
    // Le message seul : une erreur de `execFileSync` porte aussi la sortie de la CLI.
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
