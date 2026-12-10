import { describe, expect, it } from "vitest";
import { pickedWorkday, workdayTime } from "./workday-picker";

describe("workdayTime", () => {
  it.each([
    [510, "08:30"],
    [444, "07:24"],
    [60, "01:00"],
    [1, "00:01"],
    [1439, "23:59"],
    // 24 h, admise par l'API mais hors du sélecteur : sa dernière minute.
    [1440, "23:59"],
  ])(
    "préremplit le sélecteur d'une journée de %i minutes à « %s »",
    (workday, time) => {
      expect(workdayTime(workday)).toBe(time);
    },
  );
});

describe("pickedWorkday", () => {
  it.each([
    ["07:24", 444],
    ["08:00", 480],
    ["00:01", 1],
    ["23:59", 1439],
  ])(
    "rend la journée choisie au sélecteur, « %s » : %i minutes",
    (time, workday) => {
      expect(pickedWorkday(time, 510)).toBe(workday);
    },
  );

  it.each([
    ["« 00:00 », une journée nulle", "00:00"],
    ["la journée déjà réglée", "08:30"],
  ])("ne change rien pour %s", (_, time) => {
    expect(pickedWorkday(time, 510)).toBeNull();
  });

  it("lève une RangeError sur une heure mal formée", () => {
    expect(() => pickedWorkday("24:00", 510)).toThrow(RangeError);
  });

  it.each([1, 444, 510, 1439])(
    "rend telle quelle la journée de %i minutes qui préremplit le sélecteur",
    (workday) => {
      expect(pickedWorkday(workdayTime(workday), 0)).toBe(workday);
    },
  );
});
