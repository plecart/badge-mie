import { afterEach, describe, expect, it, vi } from "vitest";

// Jamais contactée : le pool `pg` n'ouvre de connexion qu'à la première requête SQL.
const DATABASE_URL = "postgresql://localhost/badge-mie";

/** Importe l'entrée de la Function sous un environnement donné, à neuf. */
function start(env: Record<string, string | undefined>) {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  return import("./index");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("démarrage de la Function", () => {
  it.each([
    ["absent", undefined],
    ["vide", ""],
  ])("refuse de démarrer avec DATABASE_URL %s", async (_, value) => {
    await expect(start({ DATABASE_URL: value })).rejects.toThrow(
      "variable d'environnement manquante : DATABASE_URL",
    );
  });

  it("démarre avec DATABASE_URL seule, gardée : sans jeton, 401", async () => {
    const { default: app } = await start({ DATABASE_URL });
    const response = await app.request("/inconnue");
    expect(response.status).toBe(401);
  });
});
