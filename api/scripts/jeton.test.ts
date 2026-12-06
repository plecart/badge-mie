import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "./jeton";

// La CLI `neon` et `pg`, frontières tierces, simulées. La CLI rend l'adresse d'une branche ; le
// client note ses requêtes et rend une ligne touchée, sauf quand un test en décide autrement.
const { execFileSync, client, Client } = vi.hoisted(() => {
  const client = {
    connect: vi.fn(async () => {}),
    query:
      vi.fn<
        (
          text: string,
          values?: unknown[],
        ) => Promise<{ rows: unknown[]; rowCount: number | null }>
      >(),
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
  };
});
vi.mock("node:child_process", () => ({ execFileSync }));
vi.mock("pg", () => ({ Client }));

/** La branche visée par chaque commande valide. */
const BRANCH = ["--branch", "preprod"];

/** Le jeton affiché : la seule ligne écrite sur la sortie standard. */
function printedToken(): string {
  const lines = vi.mocked(console.log).mock.calls;
  expect(lines).toEqual([[expect.any(String)]]);
  return String(lines[0]?.[0]);
}

/** L'empreinte SHA-256 d'un jeton, sur ses octets UTF-8, comme la garde de l'API. */
function sha256(token: string): Buffer {
  return createHash("sha256").update(token).digest();
}

beforeEach(() => {
  vi.resetAllMocks();
  client.query.mockResolvedValue({ rows: [], rowCount: 1 });
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

describe("arguments de jeton", () => {
  /** Le refus d'une action ou d'un nombre de positionnels fautif. */
  const ACTION = "action et nom attendus";
  /** Le refus d'un nom fautif. */
  const NAME = "nom attendu";

  it.each([
    ["sans action ni nom", [...BRANCH], ACTION],
    ["sans nom", ["creer", ...BRANCH], ACTION],
    ["avec une action inconnue", ["supprimer", "Alice", ...BRANCH], ACTION],
    [
      "avec une action héritée d'Object",
      ["toString", "Alice", ...BRANCH],
      ACTION,
    ],
    ["avec deux noms", ["creer", "Alice", "Bob", ...BRANCH], ACTION],
    ["avec un nom vide", ["creer", "", ...BRANCH], NAME],
    ["avec un nom d'espaces", ["tourner", "  ", ...BRANCH], NAME],
    ["avec un nom à espace au bord", ["creer", "Alice ", ...BRANCH], NAME],
    ["sans --branch", ["creer", "Alice"], "branche attendue"],
    [
      "avec une branche vide",
      ["creer", "Alice", "--branch="],
      "branche attendue",
    ],
    [
      "avec une branche en option",
      ["creer", "Alice", "--branch=-x"],
      "branche attendue",
    ],
    [
      "avec --branch sans valeur",
      ["creer", "Alice", "--branch"],
      "argument missing",
    ],
    [
      "avec une option inconnue",
      ["creer", "Alice", ...BRANCH, "--nom=x"],
      "Unknown option",
    ],
  ])(
    "refuse %s, sans se connecter ni afficher de jeton",
    async (_, args, message) => {
      await expect(main(args)).rejects.toThrow(message);
      expect(execFileSync).not.toHaveBeenCalled();
      expect(Client).not.toHaveBeenCalled();
      expect(console.log).not.toHaveBeenCalled();
    },
  );
});

describe("jeton creer", () => {
  it("affiche une seule fois un jeton de 32 octets aléatoires, en 43 caractères base64url", async () => {
    await main(["creer", "Alice", ...BRANCH]);
    const token = printedToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
  });

  it("ajoute l'utilisateur nommé avec l'empreinte SHA-256 du jeton affiché, en une requête", async () => {
    await main(["creer", "Alice", ...BRANCH]);
    const fingerprint = sha256(printedToken());
    expect(fingerprint).toHaveLength(32);
    expect(client.query.mock.calls).toEqual([
      [
        "insert into utilisateur (nom, empreinte) values ($1, $2)",
        ["Alice", fingerprint],
      ],
    ]);
  });

  it("refuse un nom déjà pris, sans afficher de jeton", async () => {
    // La violation d'unicité de `nom`, telle que `pg` la rejette : un `DatabaseError` de code 23505.
    client.query.mockRejectedValue(
      Object.assign(
        new Error(
          'duplicate key value violates unique constraint "utilisateur_nom_key"',
        ),
        { code: "23505" },
      ),
    );
    await expect(main(["creer", "Alice", ...BRANCH])).rejects.toThrow(
      new Error("nom déjà pris : Alice"),
    );
    expect(console.log).not.toHaveBeenCalled();
  });
});

describe("jeton tourner", () => {
  it("remplace l'empreinte de l'utilisateur nommé par celle du jeton affiché, sans toucher à ses pointages", async () => {
    await main(["tourner", "Alice", ...BRANCH]);
    const token = printedToken();
    // Une seule requête, sur `utilisateur` : `presence` n'est pas écrite.
    expect(client.query.mock.calls).toEqual([
      [
        "update utilisateur set empreinte = $2 where nom = $1",
        ["Alice", sha256(token)],
      ],
    ]);
  });

  it("refuse un nom inconnu, sans afficher de jeton", async () => {
    client.query.mockResolvedValue({ rows: [], rowCount: 0 });
    await expect(main(["tourner", "Alice", ...BRANCH])).rejects.toThrow(
      "utilisateur inconnu : Alice",
    );
    expect(console.log).not.toHaveBeenCalled();
  });
});

describe("jeton émis", () => {
  /** Une valeur qui porte le jeton : son texte, ou ses octets en UTF-8 ou décodés du base64url. */
  function carries(value: unknown, token: string): boolean {
    if (typeof value === "string") return value.includes(token);
    return (
      Buffer.isBuffer(value) &&
      [Buffer.from(token), Buffer.from(token, "base64url")].some((secret) =>
        value.includes(secret),
      )
    );
  }

  it.each(["creer", "tourner"])(
    "%s écrit sur la branche nommée, puis ferme la connexion",
    async (action) => {
      await main([action, "Alice", "--branch", "main"]);
      expect(execFileSync).toHaveBeenCalledWith(
        process.execPath,
        expect.arrayContaining(["main"]),
        expect.anything(),
      );
      expect(client.end).toHaveBeenCalled();
    },
  );

  it.each(["creer", "tourner"])(
    "%s ne met le jeton ni dans le texte ni dans les paramètres d'une requête",
    async (action) => {
      await main([action, "Alice", ...BRANCH]);
      const token = printedToken();
      const sent = client.query.mock.calls.flatMap(([text, values = []]) => [
        text,
        ...values,
      ]);
      expect(sent).not.toEqual([]);
      expect(sent.filter((value) => carries(value, token))).toEqual([]);
    },
  );

  it("change à chaque appel", async () => {
    await main(["creer", "Alice", ...BRANCH]);
    await main(["tourner", "Alice", ...BRANCH]);
    const tokens = vi.mocked(console.log).mock.calls.map(([token]) => token);
    expect(tokens).toHaveLength(2);
    expect(new Set(tokens).size).toBe(2);
  });
});

describe("échec de la base", () => {
  it.each(["creer", "tourner"])(
    "%s rejette l'erreur telle quelle, sans afficher de jeton",
    async (action) => {
      const failure = Object.assign(new Error("connexion perdue"), {
        code: "08006",
      });
      client.query.mockRejectedValue(failure);
      await expect(main([action, "Alice", ...BRANCH])).rejects.toBe(failure);
      expect(console.log).not.toHaveBeenCalled();
    },
  );
});
