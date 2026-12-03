import { describe, expect, it } from "vitest";
import { followCurrentWeek, isCurrentWeek } from "./current-week";

describe("isCurrentWeek", () => {
  it.each([
    ["passée", "2026-11-16", false],
    ["en cours", "2026-11-23", true],
    ["à venir", "2026-11-30", false],
  ])(
    "dit de la semaine %s, lundi %s, si elle est la semaine en cours : %s",
    (_, displayed, current) => {
      expect(isCurrentWeek(displayed, "2026-11-23")).toBe(current);
    },
  );
});

describe("followCurrentWeek", () => {
  it("passe à la nouvelle semaine en cours un écran qui affichait l'ancienne", () => {
    expect(followCurrentWeek("2026-11-16", "2026-11-16", "2026-11-23")).toBe(
      "2026-11-23",
    );
  });

  it("garde la semaine passée qu'affiche l'écran", () => {
    expect(followCurrentWeek("2026-11-09", "2026-11-16", "2026-11-23")).toBe(
      "2026-11-09",
    );
  });

  it("garde la semaine à venir qu'affiche l'écran", () => {
    expect(followCurrentWeek("2026-11-30", "2026-11-16", "2026-11-23")).toBe(
      "2026-11-30",
    );
  });
});
