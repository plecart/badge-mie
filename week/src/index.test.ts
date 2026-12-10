import { describe, expect, it } from "vitest";
import {
  addWeeks,
  dayDuration,
  dayMinutes,
  dayLabel,
  DEFAULT_WORKDAY_MINUTES,
  departureFollowsArrival,
  emptyDay,
  formatDuration,
  holidays,
  isIsoDate,
  isLive,
  isMonday,
  isNonWorkingDay,
  isoWeek,
  isoWeekYear,
  isTime,
  isTimeOrNull,
  isWorkdayMinutes,
  minutesOf,
  mondayOf,
  type PresenceDay,
  reachesWorkday,
  weekDates,
  weekDays,
  weekRangeLabel,
  weekTarget,
  weekTotal,
} from "@badge-mie/week";

/** Une journée de travail de 8 h 30, en minutes : celle des cas qui ne font pas varier la journée. */
const WORKDAY = 510;

// Garde du fuseau épinglé par `vitest.config.ts` : sans lui, une méthode de date locale prise
// pour sa jumelle UTC passerait inaperçue dans ce module.
describe("fuseau de la suite", () => {
  it.each([
    ["en hiver", "2026-01-15T00:00:00Z"],
    ["en été", "2026-07-15T00:00:00Z"],
  ])("place minuit UTC la veille, %s", (_, instant) => {
    expect(new Date(instant).getDate()).toBe(14);
  });
});

describe("isIsoDate", () => {
  it.each(["2026-11-16", "2024-02-29", "0099-12-31"])(
    "accepte la date réelle %s",
    (value) => {
      expect(isIsoDate(value)).toBe(true);
    },
  );

  it.each([
    "2026-02-30",
    "2026-13-01",
    "16-11-2026",
    "2026-1-5",
    "2025-02-29",
    "",
  ])("refuse « %s », qui n'est pas une date réelle AAAA-MM-JJ", (value) => {
    expect(isIsoDate(value)).toBe(false);
  });
});

describe("isTime", () => {
  it.each(["00:00", "08:05", "23:59"])("accepte l'heure %s", (value) => {
    expect(isTime(value)).toBe(true);
  });

  it.each(["08:00:00", "8:00", "24:00", "07:60", "08h00", ""])(
    "refuse « %s », qui n'est pas une heure HH:MM",
    (value) => {
      expect(isTime(value)).toBe(false);
    },
  );
});

describe("isTimeOrNull", () => {
  it.each([null, "08:30"])("accepte %j, une heure admise", (value) => {
    expect(isTimeOrNull(value)).toBe(true);
  });

  // Chaque cas dans son tableau : `it.each` étale un tableau nu en arguments.
  it.each([[830], [["08:30"]], ["8:30"], [undefined]])(
    "refuse %j, qui n'est ni une heure HH:MM ni null",
    (value) => {
      expect(isTimeOrNull(value)).toBe(false);
    },
  );
});

describe("mondayOf", () => {
  it.each([
    ["2026-11-22", "2026-11-16"],
    ["2026-11-16", "2026-11-16"],
    ["2026-12-01", "2026-11-30"],
    ["2027-01-01", "2026-12-28"],
    ["2026-01-01", "2025-12-29"],
  ])("rend le lundi de la semaine du %s : %s", (date, monday) => {
    expect(mondayOf(date)).toBe(monday);
  });
});

describe("isMonday", () => {
  it.each([
    ["2026-11-16", true],
    ["2026-11-17", false],
    ["2026-11-22", false],
    ["2026-02-30", false],
    ["16-11-2026", false],
  ])("dit si %s est un lundi AAAA-MM-JJ réel : %s", (value, expected) => {
    expect(isMonday(value)).toBe(expected);
  });
});

describe("holidays", () => {
  it.each([
    [
      2026,
      [
        "2026-01-01",
        "2026-04-06",
        "2026-05-01",
        "2026-05-08",
        "2026-05-14",
        "2026-05-25",
        "2026-07-14",
        "2026-08-15",
        "2026-11-01",
        "2026-11-11",
        "2026-12-25",
      ],
    ],
    [
      2027,
      [
        "2027-01-01",
        "2027-03-29",
        "2027-05-01",
        "2027-05-06",
        "2027-05-08",
        "2027-05-17",
        "2027-07-14",
        "2027-08-15",
        "2027-11-01",
        "2027-11-11",
        "2027-12-25",
      ],
    ],
  ])(
    "rend les onze fériés nationaux de %i, dans l'ordre du calendrier",
    (year, dates) => {
      expect(holidays(year)).toEqual(dates);
    },
  );

  it.each([
    [
      2008,
      "le 1er mai",
      [
        "2008-01-01",
        "2008-03-24",
        "2008-05-01",
        "2008-05-08",
        "2008-05-12",
        "2008-07-14",
        "2008-08-15",
        "2008-11-01",
        "2008-11-11",
        "2008-12-25",
      ],
    ],
    [
      2059,
      "le 8 mai",
      [
        "2059-01-01",
        "2059-03-31",
        "2059-05-01",
        "2059-05-08",
        "2059-05-19",
        "2059-07-14",
        "2059-08-15",
        "2059-11-01",
        "2059-11-11",
        "2059-12-25",
      ],
    ],
  ])(
    "rend dix dates distinctes en %i, l'Ascension tombée %s",
    (year, _, dates) => {
      expect(holidays(year)).toEqual(dates);
    },
  );

  it.each([
    [2285, "2285-03-23", "Pâques au plus tôt, le 22 mars"],
    [2038, "2038-04-26", "Pâques au plus tard, le 25 avril"],
    [2049, "2049-04-19", "la correction de l'algorithme pour le 18 avril"],
  ])("place le lundi de Pâques %i le %s, %s", (year, date) => {
    expect(holidays(year)).toContain(date);
  });
});

describe("isNonWorkingDay", () => {
  it.each([
    ["2026-11-21", "un samedi"],
    ["2026-11-22", "un dimanche"],
    ["2026-11-11", "un férié en semaine"],
    ["2026-11-01", "un férié un dimanche"],
    ["2027-01-01", "un férié d'une autre année"],
  ])("compte le %s, %s, en jour non travaillé", (value) => {
    expect(isNonWorkingDay(value)).toBe(true);
  });

  it.each([
    ["2026-11-18", "un mercredi ordinaire"],
    ["2026-04-03", "le Vendredi saint, férié en Alsace-Moselle seulement"],
    ["2026-02-30", "une date impossible"],
    ["21-11-2026", "un samedi hors format AAAA-MM-JJ"],
  ])("ne compte pas « %s », %s, en jour non travaillé", (value) => {
    expect(isNonWorkingDay(value)).toBe(false);
  });
});

describe("isoWeek", () => {
  it.each([
    ["2026-01-01", 1],
    ["2026-12-31", 53],
    ["2026-11-18", 47],
    ["2027-01-01", 53],
    ["2025-12-31", 1],
  ])("rend le numéro de semaine ISO 8601 du %s : %i", (date, week) => {
    expect(isoWeek(date)).toBe(week);
  });
});

describe("isoWeekYear", () => {
  it.each([
    ["2026-11-23", 2026],
    ["2025-12-29", 2026],
    ["2026-12-28", 2026],
    ["2027-01-01", 2026],
  ])(
    "rend l'année de la semaine ISO du %s, celle de son jeudi : %i",
    (date, year) => {
      expect(isoWeekYear(date)).toBe(year);
    },
  );
});

describe("weekDates", () => {
  it("rend les sept dates du lundi au dimanche, d'une année sur l'autre", () => {
    expect(weekDates("2026-12-28")).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]);
  });
});

describe("addWeeks", () => {
  it.each([
    ["2026-11-16", -1, "2026-11-09"],
    ["2026-11-09", 1, "2026-11-16"],
    ["2027-01-04", -1, "2026-12-28"],
    ["2026-11-30", 5, "2027-01-04"],
  ])(
    "rend le lundi de %s décalé de %i semaine(s) : %s",
    (monday, weeks, shifted) => {
      expect(addWeeks(monday, weeks)).toBe(shifted);
    },
  );
});

describe("weekRangeLabel", () => {
  it.each([
    ["2026-11-16", "16 – 22 novembre"],
    ["2026-01-05", "5 – 11 janvier"],
  ])("écrit la semaine du %s dans un seul mois : « %s »", (monday, label) => {
    expect(weekRangeLabel(monday)).toBe(label);
  });

  it.each([
    ["2026-11-30", "30 nov. – 6 déc."],
    ["2026-12-28", "28 déc. – 3 janv."],
    ["2026-10-26", "26 oct. – 1 nov."],
  ])(
    "abrège les deux mois de la semaine du %s, à cheval : « %s »",
    (monday, label) => {
      expect(weekRangeLabel(monday)).toBe(label);
    },
  );
});

describe("dayLabel", () => {
  it("écrit un jour ouvré en toutes lettres, sans l'année", () => {
    expect(dayLabel("2026-11-18")).toBe("mercredi 18 novembre");
  });

  it.each([
    ["2026-11-21", "samedi 21 novembre"],
    ["2026-11-22", "dimanche 22 novembre"],
  ])("écrit aussi un jour du week-end, le %s : « %s »", (date, label) => {
    expect(dayLabel(date)).toBe(label);
  });

  it("écrit le 1er du mois sans zéro", () => {
    expect(dayLabel("2025-12-01")).toBe("lundi 1 décembre");
  });
});

describe("weekDays", () => {
  it("marque aujourd'hui et les jours à venir de la semaine en cours", () => {
    expect(weekDays("2026-11-16", "2026-11-18")).toMatchObject([
      { date: "2026-11-16", isToday: false, isFuture: false },
      { date: "2026-11-17", isToday: false, isFuture: false },
      { date: "2026-11-18", isToday: true, isFuture: false },
      { date: "2026-11-19", isToday: false, isFuture: true },
      { date: "2026-11-20", isToday: false, isFuture: true },
      { date: "2026-11-21", isToday: false, isFuture: true },
      { date: "2026-11-22", isToday: false, isFuture: true },
    ]);
  });

  it("marque les jours non travaillés d'une semaine avec un férié, le mercredi 11 novembre", () => {
    const nonWorking = weekDays("2026-11-09", "2026-11-24")
      .filter((day) => day.isNonWorking)
      .map((day) => day.date);
    expect(nonWorking).toEqual(["2026-11-11", "2026-11-14", "2026-11-15"]);
  });

  it.each([
    ["un samedi", "2026-11-21"],
    ["un dimanche", "2026-11-22"],
  ])("marque aujourd'hui %s, le %s", (_, today) => {
    const marked = weekDays("2026-11-16", today).filter((day) => day.isToday);
    expect(marked.map((day) => day.date)).toEqual([today]);
  });

  it("ne marque aucun jour d'une semaine passée", () => {
    const marked = weekDays("2026-11-09", "2026-11-18").filter(
      (day) => day.isToday || day.isFuture,
    );
    expect(marked).toEqual([]);
  });
});

describe("dates invalides", () => {
  it.each([
    ["mondayOf", () => mondayOf("2026-02-30")],
    ["isoWeek", () => isoWeek("2026-02-30")],
    ["isoWeekYear", () => isoWeekYear("2026-02-30")],
    ["weekDates", () => weekDates("2026-02-30")],
    ["weekDays (lundi)", () => weekDays("2026-02-30", "2026-11-18")],
    ["weekDays (aujourd'hui)", () => weekDays("2026-11-16", "2026-02-30")],
    ["weekRangeLabel", () => weekRangeLabel("2026-02-30")],
    ["addWeeks", () => addWeeks("2026-02-30", 1)],
    ["dayLabel", () => dayLabel("2026-02-30")],
  ])("%s lève une RangeError qui nomme la date", (_, call) => {
    expect(call).toThrow(
      new RangeError("date invalide : « 2026-02-30 », attendu AAAA-MM-JJ"),
    );
  });
});

describe("lundis invalides", () => {
  it.each([
    ["weekDates", () => weekDates("2026-11-18")],
    ["weekDays", () => weekDays("2026-11-18", "2026-11-18")],
    ["weekRangeLabel", () => weekRangeLabel("2026-11-18")],
    ["addWeeks", () => addWeeks("2026-11-18", 1)],
  ])("%s lève une RangeError sur un mercredi", (_, call) => {
    expect(call).toThrow(
      new RangeError("lundi invalide : « 2026-11-18 », attendu un lundi"),
    );
  });
});

describe("minutesOf", () => {
  it.each([
    ["00:00", 0],
    ["08:30", 510],
    ["23:59", 1439],
  ])("rend de « %s » %i minutes depuis minuit", (time, minutes) => {
    expect(minutesOf(time)).toBe(minutes);
  });

  it.each(["24:00", "8:30"])(
    "lève une RangeError qui nomme l'heure mal formée « %s »",
    (time) => {
      expect(() => minutesOf(time)).toThrow(
        new RangeError(`heure invalide : « ${time} », attendu HH:MM`),
      );
    },
  );
});

describe("dayDuration", () => {
  it("rend la présence d'un jour complet en minutes", () => {
    expect(dayDuration("08:12", "15:54")).toBe(462);
  });

  it.each([
    ["arrivée seule", "08:12", null],
    ["départ seul", null, "15:54"],
    ["aucune heure", null, null],
  ])("rend null pour un jour incomplet : %s", (_, arrival, departure) => {
    expect(dayDuration(arrival, departure)).toBeNull();
  });
});

describe("departureFollowsArrival", () => {
  it("admet un départ après l'arrivée", () => {
    expect(departureFollowsArrival("08:30", "17:00")).toBe(true);
  });

  it.each([
    ["égal à l'arrivée", "09:00", "09:00"],
    ["avant l'arrivée", "10:00", "09:00"],
  ])("refuse un départ %s", (_, arrival, departure) => {
    expect(departureFollowsArrival(arrival, departure)).toBe(false);
  });

  it.each([
    ["arrivée seule", "08:30", null],
    ["départ seul", null, "17:00"],
    ["aucune heure", null, null],
  ])("admet un jour incomplet : %s", (_, arrival, departure) => {
    expect(departureFollowsArrival(arrival, departure)).toBe(true);
  });
});

describe("DEFAULT_WORKDAY_MINUTES", () => {
  it("vaut une journée de 8 h 30", () => {
    expect(formatDuration(DEFAULT_WORKDAY_MINUTES)).toBe("8 h 30");
  });
});

describe("isWorkdayMinutes", () => {
  it.each([1, 510, 1440])(
    "accepte %i, une journée entière de 1 à 1440 minutes",
    (value) => {
      expect(isWorkdayMinutes(value)).toBe(true);
    },
  );

  // Chaque cas dans son tableau : `it.each` étale un tableau nu en arguments.
  it.each([[0], [1441], [7.5], ["420"], [null], [undefined], [NaN]])(
    "refuse %o, qui n'est pas un entier de minutes de 1 à 1440",
    (value) => {
      expect(isWorkdayMinutes(value)).toBe(false);
    },
  );
});

describe("weekTarget", () => {
  it("vaut à la journée par défaut l'objectif de 42 h 30", () => {
    const target = weekTarget(DEFAULT_WORKDAY_MINUTES);
    expect([target, formatDuration(target)]).toEqual([2550, "42 h 30"]);
  });

  it.each([
    [420, "35 h 00"],
    [444, "37 h 00"],
  ])(
    "vaut cinq journées : à une journée de %i minutes, « %s »",
    (workday, text) => {
      expect(formatDuration(weekTarget(workday))).toBe(text);
    },
  );
});

/**
 * Le total de la semaine du lundi `monday` à la journée `workday`, chaque jour compté par
 * `dayMinutes` : les journées de `days`, et des journées vides pour les autres jours ; le jour
 * `clock.date` à l'heure courante `clock.time`.
 */
function totalOfWeek(
  monday: string,
  workday: number,
  days: PresenceDay[] = [],
  clock?: { date: string; time: string },
): number {
  const byDate = new Map(days.map((day) => [day.jour, day]));
  return weekTotal(
    weekDates(monday).map((jour) =>
      dayMinutes(
        byDate.get(jour) ?? emptyDay(jour),
        workday,
        jour === clock?.date ? clock.time : undefined,
      ),
    ),
  );
}

describe("dayMinutes", () => {
  it.each([
    [
      "à un férié en semaine pointé à l'arrivée seule",
      { jour: "2026-11-11", arrivee: "09:00", depart: null },
    ],
    [
      "à un férié en semaine pointé au départ seul",
      { jour: "2026-11-11", arrivee: null, depart: "17:00" },
    ],
    ["à un férié un dimanche sans pointage", emptyDay("2026-11-01")],
    ["à un jour ouvré sans pointage", emptyDay("2026-11-10")],
    ["à un samedi sans pointage", emptyDay("2026-11-14")],
  ])("ne compte rien %s", (_, day) => {
    expect(dayMinutes(day, WORKDAY)).toBeNull();
  });

  it("compte les heures pointées d'un samedi", () => {
    expect(
      dayMinutes(
        { jour: "2026-11-14", arrivee: "09:00", depart: "11:30" },
        WORKDAY,
      ),
    ).toBe(150);
  });

  // La journée et le total avant les journées : `%i` prendrait sinon le tableau des journées.
  it.each([
    ["2026-11-09", "sans pointage", 510, 510, []],
    ["2026-11-09", "sans pointage", 420, 420, []],
    [
      "2026-11-09",
      "au férié pointé de 09:00 à 12:00",
      510,
      180,
      [{ jour: "2026-11-11", arrivee: "09:00", depart: "12:00" }],
    ],
    [
      "2026-11-09",
      "au férié pointé à l'arrivée seule",
      510,
      0,
      [{ jour: "2026-11-11", arrivee: "09:00", depart: null }],
    ],
    ["2026-10-26", "sans pointage, au férié un dimanche", 510, 0, []],
    [
      "2026-11-09",
      "au férié pointé de 09:00 à 17:30, compté une fois",
      420,
      510,
      [{ jour: "2026-11-11", arrivee: "09:00", depart: "17:30" }],
    ],
    [
      "2026-11-23",
      "au samedi pointé de 09:00 à 17:30",
      420,
      510,
      [{ jour: "2026-11-28", arrivee: "09:00", depart: "17:30" }],
    ],
  ])(
    "totalise la semaine du %s %s, à une journée de %i minutes : %i minutes",
    (monday, _, workday, total, days) => {
      expect(totalOfWeek(monday, workday, days)).toBe(total);
    },
  );

  it("totalise à une journée de 7 h 00 la semaine du lundi de Pâques 2026-04-06 non pointé et de quatre jours de 7 h 00 : « 35 h 00 / 35 h 00 »", () => {
    const days = ["2026-04-07", "2026-04-08", "2026-04-09", "2026-04-10"].map(
      (jour) => ({ jour, arrivee: "08:00", depart: "15:00" }),
    );
    const total = totalOfWeek("2026-04-06", 420, days);
    expect([formatDuration(total), formatDuration(weekTarget(420))]).toEqual([
      "35 h 00",
      "35 h 00",
    ]);
  });

  it.each([
    [
      "une date invalide",
      { jour: "2026-02-30", arrivee: null, depart: null },
      "date invalide : « 2026-02-30 », attendu AAAA-MM-JJ",
    ],
    [
      "une heure invalide",
      { jour: "2026-11-10", arrivee: "8:00", depart: "17:00" },
      "heure invalide : « 8:00 », attendu HH:MM",
    ],
  ])("lève une RangeError qui nomme %s", (_, day, message) => {
    expect(() => dayMinutes(day, WORKDAY)).toThrow(new RangeError(message));
  });
});

/** Le mardi 24 novembre 2026, aujourd'hui du cas de référence de l'issue #33 : arrivée à 08:15. */
const TUESDAY_OPEN: PresenceDay = {
  jour: "2026-11-24",
  arrivee: "08:15",
  depart: null,
};

/** Le mardi 24 novembre 2026, arrivée corrigée à 09:00, sans départ. */
const ARRIVAL_AT_NINE: PresenceDay = { ...TUESDAY_OPEN, arrivee: "09:00" };

/** Le lundi 23 novembre 2026 du cas de référence de l'issue #33, pointé de 08:00 à 16:30. */
const MONDAY_FULL: PresenceDay = {
  jour: "2026-11-23",
  arrivee: "08:00",
  depart: "16:30",
};

describe("total de la semaine en direct", () => {
  it.each([
    ["à 11:27", "11 h 42", TUESDAY_OPEN, "11:27"],
    ["à 11:28", "11 h 43", TUESDAY_OPEN, "11:28"],
    [
      "après son départ pointé à 16:45",
      "17 h 00",
      { ...TUESDAY_OPEN, depart: "16:45" },
      "16:46",
    ],
  ])(
    "totalise la semaine du 2026-11-23, le mardi %s, en « %s »",
    (_, text, tuesday, time) => {
      const total = totalOfWeek("2026-11-23", WORKDAY, [MONDAY_FULL, tuesday], {
        date: "2026-11-24",
        time,
      });
      expect(formatDuration(total)).toBe(text);
    },
  );
});

/** Le mardi 24 novembre 2026, arrivée à 08:00, sans départ. */
const OPEN_AT_EIGHT: PresenceDay = { ...TUESDAY_OPEN, arrivee: "08:00" };

/** L'heure `HH:MM` qui suit 08:00 de `minutes` minutes, dans la même journée. */
function eightPlus(minutes: number): string {
  const total = 8 * 60 + minutes;
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

describe("reachesWorkday", () => {
  it.each([
    ["un lundi pointé de 08:00 à 16:30", MONDAY_FULL, undefined],
    ["une arrivée à 08:00 sans départ, à 16:30", OPEN_AT_EIGHT, "16:30"],
    [
      "un samedi pointé de 09:00 à 17:30",
      { jour: "2026-11-28", arrivee: "09:00", depart: "17:30" },
      undefined,
    ],
    [
      "un dimanche pointé de 09:00 à 17:30",
      { jour: "2026-11-29", arrivee: "09:00", depart: "17:30" },
      undefined,
    ],
    [
      "un férié en semaine pointé de 09:00 à 17:30",
      { jour: "2026-11-11", arrivee: "09:00", depart: "17:30" },
      undefined,
    ],
  ])("atteint la journée de travail pour %s", (_, day, now) => {
    expect(reachesWorkday(day, WORKDAY, now)).toBe(true);
  });

  it.each([
    [
      "un lundi pointé de 08:00 à 16:29",
      { ...MONDAY_FULL, depart: "16:29" },
      undefined,
    ],
    ["une arrivée à 08:00 sans départ, à 16:29", OPEN_AT_EIGHT, "16:29"],
    [
      "une arrivée à 08:00 sans départ, sans heure courante",
      OPEN_AT_EIGHT,
      undefined,
    ],
    [
      "un férié en semaine sans pointage, crédité d'une journée",
      emptyDay("2026-11-11"),
      undefined,
    ],
  ])("n'atteint pas la journée de travail pour %s", (_, day, now) => {
    expect(reachesWorkday(day, WORKDAY, now)).toBe(false);
  });

  it.each([
    [510, 509, false],
    [510, 510, true],
    [420, 419, false],
    [420, 420, true],
  ])(
    "lit son seuil dans la journée passée : à une journée de %i minutes, à %i minutes, pointées ou en direct, %s",
    (workday, minutes, reached) => {
      const end = eightPlus(minutes);
      expect([
        reachesWorkday({ ...OPEN_AT_EIGHT, depart: end }, workday),
        reachesWorkday(OPEN_AT_EIGHT, workday, end),
      ]).toEqual([reached, reached]);
    },
  );

  it("un jour de 7 h 00 pointées atteint la journée de 7 h 00, pas celle de 8 h 30", () => {
    const day = { ...MONDAY_FULL, depart: "15:00" };
    expect([reachesWorkday(day, 420), reachesWorkday(day, 510)]).toEqual([
      true,
      false,
    ]);
  });

  it("lève une RangeError qui nomme une heure courante mal formée", () => {
    expect(() => reachesWorkday(MONDAY_FULL, WORKDAY, "8:00")).toThrow(
      new RangeError("heure invalide : « 8:00 », attendu HH:MM"),
    );
  });
});

describe("isLive", () => {
  it.each([
    ["une arrivée à 08:15 sans départ, à 11:27", TUESDAY_OPEN, "11:27"],
    ["une arrivée à 09:00 sans départ, à 09:00", ARRIVAL_AT_NINE, "09:00"],
  ])("dit en direct %s", (_, day, now) => {
    expect(isLive(day, now)).toBe(true);
  });

  it.each([
    ["une arrivée à venir à 09:00, à 08:40", ARRIVAL_AT_NINE, "08:40"],
    ["un jour complet", { ...TUESDAY_OPEN, depart: "16:45" }, "17:00"],
    [
      "un jour qui n'a qu'un départ",
      { ...TUESDAY_OPEN, arrivee: null, depart: "17:00" },
      "18:00",
    ],
    ["un férié en semaine sans pointage", emptyDay("2026-11-11"), "10:00"],
  ])("ne dit pas en direct %s", (_, day, now) => {
    expect(isLive(day, now)).toBe(false);
  });

  it.each([
    ["une heure courante mal formée", emptyDay("2026-11-24"), "8:00", "8:00"],
    [
      "l'arrivée mal formée d'un jour sans départ",
      { ...TUESDAY_OPEN, arrivee: "8:15" },
      "09:00",
      "8:15",
    ],
  ])("lève une RangeError qui nomme %s", (_, day, now, invalid) => {
    expect(() => isLive(day, now)).toThrow(
      new RangeError(`heure invalide : « ${invalid} », attendu HH:MM`),
    );
  });
});

describe("dayMinutes en direct, à l'heure courante", () => {
  it.each([
    ["11:27", 192],
    ["11:28", 193],
  ])(
    "compte d'une arrivée à 08:15 sans départ, à %s, %i minutes",
    (now, minutes) => {
      expect(dayMinutes(TUESDAY_OPEN, WORKDAY, now)).toBe(minutes);
    },
  );

  it.each([
    ["08:40", null],
    ["09:00", 0],
  ])("compte d'une arrivée à venir à 09:00, à %s, %j", (now, minutes) => {
    expect(dayMinutes(ARRIVAL_AT_NINE, WORKDAY, now)).toBe(minutes);
  });

  it("compte d'un jour complet ses heures pointées, pas l'heure courante", () => {
    expect(
      dayMinutes(
        { ...TUESDAY_OPEN, arrivee: "08:12", depart: "15:54" },
        WORKDAY,
        "11:27",
      ),
    ).toBe(462);
  });

  it.each([
    [
      "un jour qui n'a qu'un départ",
      { ...TUESDAY_OPEN, arrivee: null, depart: "17:00" },
    ],
    ["un jour sans aucune heure", emptyDay("2026-11-24")],
  ])("ne compte rien pour %s", (_, day) => {
    expect(dayMinutes(day, WORKDAY, "18:00")).toBeNull();
  });

  it("compte à un férié en semaine sans pointage son crédit, la journée passée, inchangé", () => {
    expect(dayMinutes(emptyDay("2026-11-11"), 420, "10:00")).toBe(420);
  });

  it.each([
    ["un jour commencé", TUESDAY_OPEN],
    ["un jour complet", { ...TUESDAY_OPEN, depart: "16:45" }],
    ["un férié en semaine sans pointage", emptyDay("2026-11-11")],
  ])(
    "lève une RangeError qui nomme une heure courante mal formée, pour %s",
    (_, day) => {
      expect(() => dayMinutes(day, WORKDAY, "8:00")).toThrow(
        new RangeError("heure invalide : « 8:00 », attendu HH:MM"),
      );
    },
  );

  it("lève une RangeError qui nomme l'arrivée mal formée d'un jour sans départ", () => {
    expect(() =>
      dayMinutes({ ...TUESDAY_OPEN, arrivee: "8:15" }, WORKDAY, "09:00"),
    ).toThrow(new RangeError("heure invalide : « 8:15 », attendu HH:MM"));
  });
});

describe("weekTotal", () => {
  it("additionne les durées des jours complets et ignore les autres", () => {
    const durations = [
      dayDuration("08:00", "15:05"),
      dayDuration("08:12", "15:54"),
      dayDuration("09:00", "17:30"),
      dayDuration("08:00", null),
    ];
    expect(weekTotal(durations)).toBe(1397);
  });

  it("rend 0 pour une semaine sans jour complet", () => {
    expect(weekTotal([null, null])).toBe(0);
  });
});

describe("formatDuration", () => {
  it.each([
    [425, "7 h 05"],
    [462, "7 h 42"],
    [1397, "23 h 17"],
    [2400, "40 h 00"],
  ])("écrit %i minutes « %s »", (minutes, text) => {
    expect(formatDuration(minutes)).toBe(text);
  });
});

describe("heures invalides", () => {
  it.each(["8:12", "24:00", "07:60", "08:12:00", ""])(
    "dayDuration lève une RangeError qui nomme l'arrivée « %s »",
    (arrival) => {
      expect(() => dayDuration(arrival, "15:54")).toThrow(
        new RangeError(`heure invalide : « ${arrival} », attendu HH:MM`),
      );
    },
  );

  it("dayDuration lève une RangeError qui nomme le départ", () => {
    expect(() => dayDuration("08:12", "24:00")).toThrow(
      new RangeError("heure invalide : « 24:00 », attendu HH:MM"),
    );
  });

  it.each([
    ["l'arrivée", "8:30", "17:00", "8:30"],
    ["le départ", "08:30", "24:00", "24:00"],
  ])(
    "departureFollowsArrival lève une RangeError qui nomme %s",
    (_, arrival, departure, invalid) => {
      expect(() => departureFollowsArrival(arrival, departure)).toThrow(
        new RangeError(`heure invalide : « ${invalid} », attendu HH:MM`),
      );
    },
  );
});
