import { describe, expect, it, vi } from "vitest";
import { branchConnectionString } from "./connexion";

// La CLI `neon`, frontière tierce, simulée : elle rend l'adresse d'une branche suivie d'un saut de
// ligne, comme `neon connection-string` (`process.stdout.write`, `neon` 9.9.2, lu le 2026-12-06).
const execFileSync = vi.hoisted(() =>
  vi.fn(
    () =>
      "postgresql://u:p@h.neon.tech/db?sslmode=require&channel_binding=require\n",
  ),
);
vi.mock("node:child_process", () => ({ execFileSync }));

describe("adresse d'une branche Neon", () => {
  it("la demande à la CLI neon, pour la branche nommée du projet Badge Mie", () => {
    branchConnectionString("preprod");
    expect(execFileSync).toHaveBeenCalledWith(
      process.execPath,
      [
        expect.stringMatching(/neon[\\/]dist[\\/]cli\.js$/),
        "connection-string",
        "preprod",
        "--project-id",
        "odd-dust-57204582",
      ],
      expect.anything(),
    );
  });

  it("rend l'adresse en verify-full, sans le saut de ligne de la CLI", () => {
    expect(branchConnectionString("preprod")).toBe(
      "postgresql://u:p@h.neon.tech/db?sslmode=verify-full&channel_binding=require",
    );
  });

  it("ne garde pas la sortie de la CLI dans l'erreur quand elle échoue", () => {
    // L'erreur de `execFileSync` porte la sortie standard en `stdout`, hors de son message
    // (Node 24.3.0, mesuré le 2026-12-06) ; Vitest compare aussi ses propriétés propres.
    execFileSync.mockImplementationOnce(() => {
      throw Object.assign(new Error("Command failed: neon"), {
        stdout: "postgresql://u:secret@h.neon.tech/db\n",
      });
    });
    expect(() => branchConnectionString("preprod")).toThrow(
      new Error("Command failed: neon"),
    );
  });

  it("refuse une sortie illisible sans la recopier dans l'erreur", () => {
    execFileSync.mockReturnValueOnce("host=h password=secret\n");
    expect(() => branchConnectionString("preprod")).toThrow(
      new Error("URL de connexion illisible"),
    );
  });
});
