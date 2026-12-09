import type { PresenceDay } from "@badge-mie/week";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DayRejectedError,
  dayRequest,
  expectSuccess,
  parseDayResponse,
  parseSettingsResponse,
  parseWeekResponse,
  readSettings,
  readSettingsRequest,
  readWeek,
  REQUEST_TIMEOUT_MS,
  ServerUnreachableError,
  TokenRejectedError,
  weekRequest,
  writeDay,
  writeSettings,
  writeSettingsRequest,
} from "./api";
import { API_URL } from "./api-url";
import { stubFetch, useFakeTimers } from "./fake-fetch";

const MONDAY = "2026-11-16";

const WEEK: PresenceDay[] = [
  { jour: "2026-11-16", arrivee: "08:30", depart: "17:12" },
  { jour: "2026-11-17", arrivee: "08:45", depart: null },
  { jour: "2026-11-18", arrivee: null, depart: null },
  { jour: "2026-11-19", arrivee: null, depart: null },
  { jour: "2026-11-20", arrivee: null, depart: null },
  { jour: "2026-11-21", arrivee: null, depart: null },
  { jour: "2026-11-22", arrivee: null, depart: null },
];

/** Une journée à écrire, le mercredi. */
const DAY: PresenceDay = {
  jour: "2026-11-18",
  arrivee: "08:30",
  depart: null,
};

/** La semaine de référence, dont la première journée est remplacée par `day`. */
function withFirstDay(day: unknown): unknown[] {
  return [day, ...WEEK.slice(1)];
}

/** Des heures qui ne sont pas `HH:MM` : avec secondes, sur un chiffre, hors bornes. */
const MALFORMED_TIMES = ["08:00:00", "8:00", "24:00"];

describe("weekRequest", () => {
  it("vise la route de la semaine du lundi", () => {
    expect(weekRequest("jeton-de-test", "2026-11-16").url).toBe(
      `${API_URL}/semaines/2026-11-16`,
    );
  });

  it("porte le jeton en en-tête Authorization Bearer", () => {
    const { init } = weekRequest("jeton-de-test", "2026-11-16");
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer jeton-de-test",
    );
  });
});

describe("parseWeekResponse", () => {
  it("rend les sept journées d'une réponse 200", () => {
    expect(parseWeekResponse(200, WEEK, MONDAY)).toEqual(WEEK);
  });

  it.each([
    ["illisible", undefined],
    ["de sept journées", WEEK],
  ])(
    "lève TokenRejectedError quand le serveur refuse le jeton (401), corps %s",
    (_, body) => {
      expect(() => parseWeekResponse(401, body, MONDAY)).toThrow(
        TokenRejectedError,
      );
    },
  );

  it.each([500, 503, 404, 300, 199])(
    "lève ServerUnreachableError sur un statut %i, même avec sept journées",
    (status) => {
      expect(() => parseWeekResponse(status, WEEK, MONDAY)).toThrow(
        ServerUnreachableError,
      );
    },
  );

  it("complète du samedi et du dimanche vides, ses heures gardées, une réponse aux cinq journées du lundi au vendredi de l'API d'avant la PR #41", () => {
    expect(parseWeekResponse(200, WEEK.slice(0, 5), MONDAY)).toEqual(WEEK);
  });

  it("accepte tout statut 2xx", () => {
    expect(parseWeekResponse(299, WEEK, MONDAY)).toEqual(WEEK);
  });

  it("lève une RangeError sur un 2xx quand le lundi demandé n'en est pas un", () => {
    expect(() => parseWeekResponse(200, WEEK, "2026-11-18")).toThrow(
      new RangeError("lundi invalide : « 2026-11-18 », attendu un lundi"),
    );
  });

  it.each([
    ["un corps illisible", undefined],
    ["un objet", { jours: WEEK }],
    ["null", null],
    ["un texte", "[]"],
    ["quatre journées", WEEK.slice(0, 4)],
    ["cinq journées qui ne vont pas du lundi au vendredi", WEEK.slice(1, 6)],
    ["six journées", WEEK.slice(0, 6)],
    ["huit journées", [...WEEK, WEEK[0]]],
    ["une journée nulle", withFirstDay(null)],
    ["une journée en texte", withFirstDay("2026-11-16")],
    ["une journée sans jour", withFirstDay({ arrivee: null, depart: null })],
    [
      "une journée sans arrivée",
      withFirstDay({ jour: "2026-11-16", depart: null }),
    ],
    [
      "une journée sans départ",
      withFirstDay({ jour: "2026-11-16", arrivee: null }),
    ],
    [
      "un jour qui n'est pas un texte",
      withFirstDay({ jour: 20261116, arrivee: null, depart: null }),
    ],
    [
      "un jour qui n'est pas une date réelle",
      withFirstDay({ jour: "2026-11-31", arrivee: null, depart: null }),
    ],
    [
      "un jour d'une autre semaine",
      withFirstDay({ jour: "2026-11-23", arrivee: null, depart: null }),
    ],
    [
      "une arrivée qui n'est ni un texte ni null",
      withFirstDay({ jour: "2026-11-16", arrivee: ["08:30"], depart: null }),
    ],
    [
      "un départ qui n'est ni un texte ni null",
      withFirstDay({ jour: "2026-11-16", arrivee: null, depart: false }),
    ],
    ...MALFORMED_TIMES.flatMap((time): [string, unknown][] => [
      [
        `une arrivée « ${time} »`,
        withFirstDay({ jour: "2026-11-16", arrivee: time, depart: null }),
      ],
      [
        `un départ « ${time} »`,
        withFirstDay({ jour: "2026-11-16", arrivee: null, depart: time }),
      ],
    ]),
  ])("lève ServerUnreachableError sur un 200 qui porte %s", (_, body) => {
    expect(() => parseWeekResponse(200, body, MONDAY)).toThrow(
      ServerUnreachableError,
    );
  });
});

describe("dayRequest", () => {
  it("écrit la journée par un PUT sur la route de son jour", () => {
    const { url, init } = dayRequest("jeton-de-test", DAY);
    expect([init.method, url]).toEqual(["PUT", `${API_URL}/jours/2026-11-18`]);
  });

  it("porte le jeton en en-tête Authorization Bearer, et le type JSON du corps", () => {
    const headers = new Headers(dayRequest("jeton-de-test", DAY).init.headers);
    expect([headers.get("Authorization"), headers.get("Content-Type")]).toEqual(
      ["Bearer jeton-de-test", "application/json"],
    );
  });

  it("porte les deux heures en corps, une heure non pointée à null", () => {
    const { init } = dayRequest("jeton-de-test", DAY);
    expect(JSON.parse(String(init.body))).toEqual({
      arrivee: "08:30",
      depart: null,
    });
  });
});

describe("parseDayResponse", () => {
  it.each([200, 204, 299])("accepte l'écriture sur un statut %i", (status) => {
    expect(parseDayResponse(status)).toBeUndefined();
  });

  it("lève TokenRejectedError quand le serveur refuse le jeton (401)", () => {
    expect(() => parseDayResponse(401)).toThrow(TokenRejectedError);
  });

  it.each([400, 404, 408, 429, 499])(
    "lève DayRejectedError, le refus classé durable, sur un statut %i",
    (status) => {
      expect(() => parseDayResponse(status)).toThrow(DayRejectedError);
    },
  );

  it.each([500, 503, 302, 199])(
    "lève ServerUnreachableError sur un statut %i",
    (status) => {
      expect(() => parseDayResponse(status)).toThrow(ServerUnreachableError);
    },
  );
});

describe("readSettingsRequest", () => {
  it("vise la route des réglages", () => {
    expect(readSettingsRequest("jeton-de-test").url).toBe(
      `${API_URL}/reglages`,
    );
  });

  it("porte le jeton en en-tête Authorization Bearer", () => {
    const { init } = readSettingsRequest("jeton-de-test");
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer jeton-de-test",
    );
  });
});

describe("parseSettingsResponse", () => {
  it.each([1, 420, 1440])(
    "rend la journée de %i minutes d'une réponse 200",
    (journee) => {
      expect(parseSettingsResponse(200, { journee })).toBe(journee);
    },
  );

  it("accepte tout statut 2xx", () => {
    expect(parseSettingsResponse(299, { journee: 420 })).toBe(420);
  });

  it("ignore les autres réglages que porterait la réponse", () => {
    expect(parseSettingsResponse(200, { journee: 420, rappels: true })).toBe(
      420,
    );
  });

  it.each([
    ["illisible", undefined],
    ["d'une journée", { journee: 420 }],
  ])(
    "lève TokenRejectedError quand le serveur refuse le jeton (401), corps %s",
    (_, body) => {
      expect(() => parseSettingsResponse(401, body)).toThrow(
        TokenRejectedError,
      );
    },
  );

  it.each([500, 503, 400, 404, 300, 199])(
    "lève ServerUnreachableError sur un statut %i, même avec une journée",
    (status) => {
      expect(() => parseSettingsResponse(status, { journee: 420 })).toThrow(
        ServerUnreachableError,
      );
    },
  );

  it.each([
    ["un corps illisible", undefined],
    ["null", null],
    ["un nombre", 420],
    ["un texte", '{"journee":420}'],
    ["un tableau", [420]],
    ["un objet sans journée", { jours: 420 }],
    ["une journée nulle", { journee: null }],
    ["une journée en texte", { journee: "420" }],
    ["une journée de 0 minute", { journee: 0 }],
    ["une journée négative", { journee: -420 }],
    ["une journée de 1441 minutes", { journee: 1441 }],
    ["une journée décimale", { journee: 420.5 }],
  ])("lève ServerUnreachableError sur un 200 qui porte %s", (_, body) => {
    expect(() => parseSettingsResponse(200, body)).toThrow(
      ServerUnreachableError,
    );
  });
});

describe("writeSettingsRequest", () => {
  it("écrit le réglage par un PUT sur la route des réglages", () => {
    const { url, init } = writeSettingsRequest("jeton-de-test", 420);
    expect([init.method, url]).toEqual(["PUT", `${API_URL}/reglages`]);
  });

  it("porte le jeton en en-tête Authorization Bearer, et le type JSON du corps", () => {
    const headers = new Headers(
      writeSettingsRequest("jeton-de-test", 420).init.headers,
    );
    expect([headers.get("Authorization"), headers.get("Content-Type")]).toEqual(
      ["Bearer jeton-de-test", "application/json"],
    );
  });

  it("porte la journée en corps", () => {
    const { init } = writeSettingsRequest("jeton-de-test", 420);
    expect(JSON.parse(String(init.body))).toEqual({ journee: 420 });
  });
});

describe("expectSuccess, la lecture de la réponse à l'écriture du réglage", () => {
  it.each([200, 204, 299])("accepte un statut %i", (status) => {
    expect(expectSuccess(status)).toBeUndefined();
  });

  it("lève TokenRejectedError quand le serveur refuse le jeton (401)", () => {
    expect(() => expectSuccess(401)).toThrow(TokenRejectedError);
  });

  it.each([400, 404, 408, 429, 500, 503, 302, 199])(
    "lève ServerUnreachableError sur un statut %i, un 400 compris",
    (status) => {
      expect(() => expectSuccess(status)).toThrow(ServerUnreachableError);
    },
  );
});

/** Suit une promesse : rend « en attente », puis `{ value }` ou `{ error }` une fois réglée. */
function track(promise: Promise<unknown>): () => unknown {
  let state: unknown = "en attente";
  void promise.then(
    (value) => (state = { value }),
    (error: unknown) => (state = { error }),
  );
  return () => state;
}

/** Les routes de l'API : l'appel, sa requête, une réponse de succès et ce qu'il en rend. */
const ROUTES = [
  {
    name: "readWeek",
    call: () => readWeek("jeton-de-test", MONDAY),
    request: weekRequest("jeton-de-test", MONDAY),
    success: () => Response.json(WEEK),
    result: WEEK,
  },
  {
    name: "writeDay",
    call: () => writeDay("jeton-de-test", DAY),
    request: dayRequest("jeton-de-test", DAY),
    success: () => new Response(null, { status: 204 }),
    result: undefined,
  },
  {
    name: "readSettings",
    call: () => readSettings("jeton-de-test"),
    request: readSettingsRequest("jeton-de-test"),
    success: () => Response.json({ journee: 420 }),
    result: 420,
  },
  {
    name: "writeSettings",
    call: () => writeSettings("jeton-de-test", 420),
    request: writeSettingsRequest("jeton-de-test", 420),
    success: () => new Response(null, { status: 204 }),
    result: undefined,
  },
];

describe("délai maximal des requêtes", () => {
  beforeEach(useFakeTimers);

  it.each(ROUTES)(
    "$name attend la réponse jusqu'au délai maximal, puis lève ServerUnreachableError",
    async ({ call }) => {
      stubFetch(null);
      const outcome = track(call());

      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1);
      expect(outcome()).toBe("en attente");

      await vi.advanceTimersByTimeAsync(1);
      expect(outcome()).toEqual({ error: expect.any(ServerUnreachableError) });
    },
  );

  it.each(ROUTES)(
    "$name rend telle quelle une réponse arrivée juste avant le délai maximal",
    async ({ call, success, result }) => {
      stubFetch({ after: REQUEST_TIMEOUT_MS - 1, response: success() });
      const outcome = track(call());

      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);

      expect(outcome()).toEqual({ value: result });
    },
  );

  it.each(ROUTES)(
    "$name envoie sa requête avec un signal qui abandonne au bout de 10 s",
    async ({ call, request, success }) => {
      const fetch = stubFetch({ after: 0, response: success() });
      const done = call();
      await vi.advanceTimersByTimeAsync(0);
      await done;

      expect(AbortSignal.timeout).toHaveBeenCalledExactlyOnceWith(10_000);
      expect(fetch).toHaveBeenCalledExactlyOnceWith(request.url, {
        ...request.init,
        signal: vi.mocked(AbortSignal.timeout).mock.results[0]?.value,
      });
    },
  );
});
