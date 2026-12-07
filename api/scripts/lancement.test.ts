import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Les autres tests importent les scripts par Vitest, qui résout un import sans extension. Node, qui
// les lance par `npm run`, ne le résout pas : seul un lancement par Node voit un tel import dans
// leur graphe statique (`src/app.ts`, `src/neon-repository.ts`…), chargé en entier avant le refus ;
// un `import()` dynamique lui échappe. Sans argument, chaque script refuse avant toute connexion :
// ni base ni CLI `neon` n'est atteinte.
describe("lancement des scripts sous Node", () => {
  it.each([
    ["migrer", "usage : npm run migrer -w api --"],
    ["jeton", "usage : npm run jeton -w api --"],
  ])("%s sans argument sort en 1 avec sa ligne d'usage", (script, usage) => {
    const path = fileURLToPath(new URL(`./${script}.ts`, import.meta.url));

    // Synchrone, l'appel échappe au délai de Vitest : borné ici, pour qu'un script qui attendrait
    // une connexion fasse rougir le test au lieu de figer la suite.
    const { status, stderr } = spawnSync(process.execPath, [path], {
      encoding: "utf8",
      timeout: 10_000,
    });

    expect(stderr).toContain(usage);
    expect(status).toBe(1);
  });
});
