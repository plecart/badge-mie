import { describe, expect, it, vi } from "vitest";
import { createNeonRepository, withVerifiedTls } from "./neon-repository";

// Le pool de `pg`, simulé : `attachDatabasePool` (`@neon/functions` 0.11.0) n'exige que son `on`,
// et le dépôt n'appelle que `query`.
const Pool = vi.hoisted(() =>
  vi.fn(function () {
    return { on: vi.fn(), query: vi.fn() };
  }),
);
vi.mock("pg", () => ({ Pool }));

// Utilisateur, mot de passe, hôte et base : la réécriture les garde tels quels.
const BASE = "postgresql://u:p@h.neon.tech/db";

describe("mode TLS de la connexion à la base", () => {
  it.each([
    [
      "remplace require et garde channel_binding",
      "?sslmode=require&channel_binding=require",
      "?sslmode=verify-full&channel_binding=require",
    ],
    ["ajoute verify-full à une URL sans sslmode", "", "?sslmode=verify-full"],
    ["garde verify-full", "?sslmode=verify-full", "?sslmode=verify-full"],
    ["remplace disable", "?sslmode=disable", "?sslmode=verify-full"],
  ])("%s", (_, query, expected) => {
    expect(withVerifiedTls(BASE + query)).toBe(BASE + expected);
  });

  it("refuse une URL illisible sans la recopier dans l'erreur", () => {
    // Vitest compare aussi le nom et `input`, où le TypeError de `new URL` recopierait l'URL.
    expect(() => withVerifiedTls("host=h password=secret")).toThrow(
      new Error("URL de connexion illisible"),
    );
  });

  it("crée le pool sur l'URL réécrite", () => {
    createNeonRepository(BASE + "?sslmode=require");
    expect(Pool).toHaveBeenLastCalledWith(
      expect.objectContaining({
        connectionString: BASE + "?sslmode=verify-full",
      }),
    );
  });
});

/** Crée le dépôt sur le pool simulé, dont chaque requête rend `rows`, et rend ce `query`. */
function repositoryWith(rows: unknown[]) {
  const repository = createNeonRepository(BASE);
  const { query } = Pool.mock.results.at(-1)!.value;
  query.mockResolvedValue({ rows });
  return { repository, query };
}

describe("requêtes du dépôt, par utilisateur", () => {
  it("retrouve l'utilisateur par l'empreinte, son identifiant bigint lu en nombre", async () => {
    const fingerprint = Buffer.alloc(32, 7);
    // `pg` rend un `bigint` en texte (`parseBigInteger`, `pg-types` 2.2.0, lu le 2026-12-06).
    const { repository, query } = repositoryWith([{ id: "7" }]);
    expect(await repository.findUser(fingerprint)).toBe(7);
    expect(query).toHaveBeenCalledWith(
      expect.stringMatching(/from utilisateur\s+where empreinte = \$1/),
      [fingerprint],
    );
  });

  it("rend null pour une empreinte qu'aucun utilisateur ne porte", async () => {
    const { repository } = repositoryWith([]);
    expect(await repository.findUser(Buffer.alloc(32))).toBeNull();
  });

  it("ne lit que les journées de l'utilisateur", async () => {
    const { repository, query } = repositoryWith([]);
    await repository.readDays(7, "2026-11-30", "2026-12-06");
    expect(query).toHaveBeenCalledWith(
      expect.stringMatching(
        /where utilisateur = \$1\s+and jour between \$2 and \$3/,
      ),
      [7, "2026-11-30", "2026-12-06"],
    );
  });

  it("écrit la journée de l'utilisateur, remplacée sur (utilisateur, jour)", async () => {
    const { repository, query } = repositoryWith([]);
    await repository.writeDay(7, {
      jour: "2026-12-01",
      arrivee: "08:00",
      depart: null,
    });
    expect(query).toHaveBeenCalledWith(
      expect.stringMatching(
        /insert into presence \(utilisateur, jour, arrivee, depart\)[\s\S]*on conflict \(utilisateur, jour\)/,
      ),
      [7, "2026-12-01", "08:00", null],
    );
  });

  it("lit la journée de travail de l'utilisateur, son smallint en nombre", async () => {
    // `pg` rend un `smallint` en nombre (`parseInteger` de l'OID 21, `pg-types` 2.2.0, lu le
    // 2026-12-09).
    const { repository, query } = repositoryWith([{ journee: 420 }]);
    expect(await repository.readWorkday(7)).toBe(420);
    expect(query).toHaveBeenCalledWith(
      expect.stringMatching(
        /select journee\s+from utilisateur\s+where id = \$1/,
      ),
      [7],
    );
  });

  it("écrit la journée de travail sur la seule ligne de l'utilisateur", async () => {
    const { repository, query } = repositoryWith([]);
    await repository.writeWorkday(7, 420);
    expect(query).toHaveBeenCalledWith(
      expect.stringMatching(
        /update utilisateur\s+set journee = \$2\s+where id = \$1/,
      ),
      [7, 420],
    );
  });
});
