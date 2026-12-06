import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { main } from "./migrer";

// La CLI `neon` et `pg`, frontières tierces, simulées. La CLI rend l'adresse d'une branche ; le
// client note ses requêtes et rend les lignes que `rowsFor` donne au texte de chacune, aucune par
// défaut : la table `presence` y est alors absente.
const { execFileSync, client, Client, pg } = vi.hoisted(() => {
  const pg: { rowsFor: (text: string) => unknown[] } = { rowsFor: () => [] };
  const client = {
    connect: vi.fn(async () => {}),
    query: vi.fn<
      (text: string, values?: unknown[]) => Promise<{ rows: unknown[] }>
    >(async (text) => ({ rows: pg.rowsFor(text) })),
    end: vi.fn(async () => {}),
  };
  return {
    execFileSync: vi.fn(
      () => "postgresql://u:p@h.neon.tech/db?sslmode=require\n",
    ),
    client,
    Client: vi.fn(function () {
      return client;
    }),
    pg,
  };
});
vi.mock("node:child_process", () => ({ execFileSync }));
vi.mock("pg", () => ({ Client }));

/** Le texte de la migration de test, dans un fichier temporaire. */
const MIGRATION = "alter table presence add column note text;";
const directory = mkdtempSync(join(tmpdir(), "migrer-"));
const FILE = join(directory, "migration.sql");
writeFileSync(FILE, MIGRATION);
afterAll(() => rmSync(directory, { recursive: true }));

/** Un jeton, lu dans l'environnement par `env:JETON_TEST`. */
const TOKEN = "jeton-de-test";
const ENV = { JETON_TEST: TOKEN, VIDE: "" };

/** Le début du refus d'un `--param` mal formé, distinct de la ligne d'usage qui suit chaque refus. */
const INVALID = "paramètre invalide :";

/** Une commande valide, sans paramètre. */
const BASE = [FILE, "--branch", "preprod"];

/** La requête qui pose un réglage de la transaction, en paramètres liés. */
const SET_CONFIG = "select set_config($1, $2, true)";

/** Tout ce que le script a écrit sur la console. */
function printed(): string {
  return [
    ...vi.mocked(console.log).mock.calls,
    ...vi.mocked(console.error).mock.calls,
  ]
    .flat()
    .join("\n");
}

beforeEach(() => {
  vi.resetAllMocks();
  pg.rowsFor = () => [];
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

describe("arguments de migrer", () => {
  it.each([
    ["sans fichier", ["--branch", "preprod"], "un seul fichier SQL attendu"],
    ["avec deux fichiers", [FILE, ...BASE], "un seul fichier SQL attendu"],
    ["sans --branch", [FILE], "branche attendue"],
    ["avec une branche vide", [FILE, "--branch="], "branche attendue"],
    ["avec une branche en option", [FILE, "--branch=-x"], "branche attendue"],
    ["avec --branch sans valeur", [FILE, "--branch"], "argument missing"],
    ["avec une option inconnue", [...BASE, "--branche=x"], "Unknown option"],
    ["avec un paramètre sans =", [...BASE, "--param", "nom"], INVALID],
    ["avec une clé vide", [...BASE, "--param", "=Alice"], INVALID],
    ["avec une clé en majuscules", [...BASE, "--param", "Nom=A"], INVALID],
    ["avec une clé pointée", [...BASE, "--param", "a.b=A"], INVALID],
    ["avec une valeur vide", [...BASE, "--param", "nom="], INVALID],
    [
      "avec une clé répétée",
      [...BASE, "--param", "nom=A", "--param", "nom=B"],
      "paramètre répété : nom",
    ],
    [
      "avec env: sans variable",
      [...BASE, "--param", "jeton=env:"],
      /variable d'environnement absente ou vide : env:$/m,
    ],
    [
      "avec une variable d'environnement absente",
      [...BASE, "--param", "jeton=env:ABSENTE"],
      "variable d'environnement absente ou vide : env:ABSENTE",
    ],
    [
      "avec une variable d'environnement vide",
      [...BASE, "--param", "jeton=env:VIDE"],
      "variable d'environnement absente ou vide : env:VIDE",
    ],
  ])("refuse %s, sans se connecter", async (_, args, message) => {
    await expect(main(args, ENV)).rejects.toThrow(message);
    expect(execFileSync).not.toHaveBeenCalled();
    expect(Client).not.toHaveBeenCalled();
  });

  it("ne recopie pas la valeur d'un paramètre refusé dans l'erreur", async () => {
    await expect(
      main([...BASE, "--param", "Jeton=secret"], ENV),
    ).rejects.toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining("secret"),
      }),
    );
  });
});

describe("transaction de migrer", () => {
  it("se connecte à la branche nommée, en verify-full", async () => {
    await main(BASE, ENV);
    expect(execFileSync).toHaveBeenCalledWith(
      process.execPath,
      expect.arrayContaining(["preprod"]),
      expect.anything(),
    );
    expect(Client).toHaveBeenCalledWith({
      connectionString: "postgresql://u:p@h.neon.tech/db?sslmode=verify-full",
    });
  });

  it("pose chaque paramètre en paramètres liés, applique le fichier, puis valide", async () => {
    await main(
      [...BASE, "--param", "nom=Alice", "--param", "jeton=env:JETON_TEST"],
      ENV,
    );
    expect(client.query.mock.calls).toEqual([
      ["begin"],
      [SET_CONFIG, ["migration.nom", "Alice"]],
      [SET_CONFIG, ["migration.jeton", TOKEN]],
      [expect.stringContaining("to_regclass('presence')")],
      [MIGRATION],
      [expect.stringContaining("to_regclass('presence')")],
      ["commit"],
    ]);
    expect(client.end).toHaveBeenCalled();
  });

  it("ne met jamais la valeur d'un paramètre dans le texte d'une requête ni sur la console", async () => {
    await main([...BASE, "--param", "jeton=env:JETON_TEST"], ENV);
    const texts = client.query.mock.calls.map(([text]) => text);
    expect(texts.filter((text) => text.includes(TOKEN))).toEqual([]);
    expect(printed()).not.toContain(TOKEN);
  });

  it("annule la transaction et rejette quand le fichier échoue", async () => {
    client.query.mockImplementation(async (text: string) => {
      if (text === MIGRATION) throw new Error("échec simulé");
      return { rows: [] };
    });
    await expect(main(BASE, ENV)).rejects.toThrow("échec simulé");
    const texts = client.query.mock.calls.map(([text]) => text);
    expect(texts.slice(texts.indexOf(MIGRATION))).toEqual([
      MIGRATION,
      "rollback",
    ]);
    expect(client.end).toHaveBeenCalled();
  });
});

describe("relevés de presence", () => {
  /** Les lignes que rend la base simulée : les colonnes de `presence`, puis 12 à chaque compte. */
  function presenceWith(columns: string[]) {
    pg.rowsFor = (text) =>
      text.includes("to_regclass")
        ? columns.map((attname) => ({ attname }))
        : text.startsWith("select count(*)")
          ? [{ count: "12" }]
          : [];
  }

  it.each([
    ["absente", [], "table absente"],
    ["sans colonne utilisateur", ["jour"], "12 lignes"],
    [
      "avec la colonne utilisateur",
      ["utilisateur", "jour"],
      "12 lignes, 12 sans utilisateur",
    ],
  ])("affiche avant et après une table %s", async (_, columns, survey) => {
    presenceWith(columns);
    await main(BASE, ENV);
    expect(vi.mocked(console.log).mock.calls).toEqual([
      [`presence avant : ${survey}`],
      [`presence après : ${survey}`],
    ]);
  });

  it("compte les lignes par les requêtes que la PR relève", async () => {
    presenceWith(["utilisateur", "jour"]);
    await main(BASE, ENV);
    const texts = client.query.mock.calls.map(([text]) => text);
    expect(texts).toContain("select count(*) from presence");
    expect(texts).toContain(
      "select count(*) from presence where utilisateur is null",
    );
  });
});

describe("0002_utilisateurs.sql", () => {
  /** Le texte de la migration, commentaires compris. */
  const sql = () =>
    readFileSync(
      new URL("../sql/0002_utilisateurs.sql", import.meta.url),
      "utf8",
    );

  it("ne contient aucune chaîne hexadécimale de 64 caractères : ni empreinte ni jeton", () => {
    expect(sql()).not.toMatch(/[0-9a-f]{64}/i);
  });

  it("ne pose pas la colonne conge (#26)", () => {
    const statements = sql().replace(/--.*$/gm, "");
    expect(statements).not.toMatch(/\bconge\b/i);
  });
});
