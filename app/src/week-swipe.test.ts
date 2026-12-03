import { describe, expect, it } from "vitest";
import {
  arrivalMonday,
  capturesSwipe,
  swipeStep,
  WEEK_ACTIONS,
  weekActionStep,
  type WeekStep,
} from "./week-swipe";

describe("capturesSwipe", () => {
  it.each([
    [-11, 0],
    [11, 0],
    [-40, 19],
    [40, -19],
  ])("capte un geste franchement horizontal, dx %i et dy %i", (dx, dy) => {
    expect(capturesSwipe({ dx, dy })).toBe(true);
  });

  it.each([
    [10, 0],
    [-10, 0],
    [4, 1],
  ])(
    "laisse aux cartes un toucher qui bouge à peine, dx %i et dy %i",
    (dx, dy) => {
      expect(capturesSwipe({ dx, dy })).toBe(false);
    },
  );

  it.each([
    [40, 20],
    [-40, -20],
    [20, 40],
    [0, 40],
  ])(
    "laisse défiler les cartes sous un geste qui n'est pas franchement horizontal, dx %i et dy %i",
    (dx, dy) => {
      expect(capturesSwipe({ dx, dy })).toBe(false);
    },
  );
});

describe("swipeStep", () => {
  // La largeur d'un écran de téléphone : un tiers fait 120 points.
  const width = 360;

  it.each([
    [-121, 1, "suivante"],
    [121, -1, "précédente"],
  ])(
    "change de semaine sous un geste lent lâché au-delà du tiers de la largeur, dx %i : %i, la %s",
    (dx, step) => {
      expect(swipeStep({ dx, vx: 0 }, width)).toBe(step);
    },
  );

  it.each([-120, 120, -100, 100])(
    "ramène en place un geste lent lâché sans dépasser le tiers de la largeur, dx %i",
    (dx) => {
      expect(swipeStep({ dx, vx: Math.sign(dx) * 0.1 }, width)).toBe(0);
    },
  );

  it.each([
    [-30, -0.6, 1],
    [30, 0.6, -1],
  ])(
    "change de semaine sous un geste vif et court, dx %i à %d point/ms : %i",
    (dx, vx, step) => {
      expect(swipeStep({ dx, vx }, width)).toBe(step);
    },
  );

  it.each([
    [-30, -0.5],
    [30, 0.5],
  ])(
    "ramène en place un geste court lâché sans dépasser 0,5 point/ms, dx %i à %d point/ms",
    (dx, vx) => {
      expect(swipeStep({ dx, vx }, width)).toBe(0);
    },
  );

  it.each([
    [-30, 0.8],
    [30, -0.8],
  ])(
    "ramène en place un geste court dont la vitesse va contre le déplacement, dx %i à %d point/ms",
    (dx, vx) => {
      expect(swipeStep({ dx, vx }, width)).toBe(0);
    },
  );

  it.each([
    [-200, 0.8, 1],
    [200, -0.8, -1],
  ])(
    "change de semaine sous un geste lâché au-delà du tiers, même vif en sens contraire, dx %i à %d point/ms : %i",
    (dx, vx, step) => {
      expect(swipeStep({ dx, vx }, width)).toBe(step);
    },
  );
});

describe("arrivalMonday", () => {
  it.each<[WeekStep, string]>([
    [1, "2026-11-16"],
    [-1, "2026-11-02"],
  ])(
    "mène à la semaine voisine quand la semaine affichée n'a pas changé depuis le lâcher, pas %i : %s",
    (step, arrival) => {
      expect(arrivalMonday("2026-11-09", step, "2026-11-09")).toBe(arrival);
    },
  );

  // Le lundi affiché au lâcher, le pas, puis le lundi qu'une autre voie a affiché pendant la fin
  // de course : « Revenir » depuis une semaine passée, l'horloge depuis l'ancienne semaine en cours.
  it.each<[string, string, WeekStep, string]>([
    ["« Revenir à cette semaine »", "2026-11-09", 1, "2026-11-30"],
    ["le changement de semaine de l'horloge", "2026-11-23", -1, "2026-11-30"],
  ])(
    "laisse la semaine qu'a affichée %s pendant la fin de course",
    (_, released, step, displayed) => {
      expect(arrivalMonday(released, step, displayed)).toBe(displayed);
    },
  );
});

describe("weekActionStep", () => {
  it("change de semaine dans le sens que lit chaque action de l'en-tête", () => {
    expect(
      WEEK_ACTIONS.map(({ name, label }) => [label, weekActionStep(name)]),
    ).toEqual([
      ["Semaine précédente", -1],
      ["Semaine suivante", 1],
    ]);
  });
});
