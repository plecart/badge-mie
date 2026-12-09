import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { PresenceDay } from "@badge-mie/week";
import { createApp } from "./app";

/** Les jetons des deux utilisateurs du dépôt factice : A, l'utilisateur 1, et B, le 2. */
const TOKEN_A = "jeton-de-a";
const TOKEN_B = "jeton-de-b";

/** L'en-tête `Authorization` qui présente un jeton. */
function bearer(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

/** L'en-tête de A, par défaut sur chaque requête. */
const AUTHORIZED = bearer(TOKEN_A);

type App = ReturnType<typeof createApp>;

/** L'empreinte SHA-256 d'un jeton, en hexadécimal : la clé d'un utilisateur du dépôt factice. */
function fingerprintOf(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/**
 * Une application sur un dépôt factice en mémoire. Il connaît deux utilisateurs par l'empreinte
 * de leur jeton, A ({@link TOKEN_A}) et B ({@link TOKEN_B}), range une ligne par utilisateur et
 * par date — `days` remplit celles de A — et une journée de travail par utilisateur, 510 minutes
 * tant qu'il n'en a pas écrit, comme le défaut de la colonne `journee`. Il rend toutes les lignes
 * de l'utilisateur quelle que soit la plage demandée, et note chaque empreinte cherchée, chaque
 * plage lue, chaque journée écrite, chaque utilisateur dont la journée de travail est lue et
 * chaque journée de travail écrite.
 */
function appWith(days: PresenceDay[] = []) {
  const users = new Map([
    [fingerprintOf(TOKEN_A), 1],
    [fingerprintOf(TOKEN_B), 2],
  ]);
  const rows = new Map([
    [1, new Map(days.map((day) => [day.jour, day]))],
    [2, new Map<string, PresenceDay>()],
  ]);
  const workdays = new Map<number, number>();
  const lookups: string[] = [];
  const reads: [string, string][] = [];
  const writes: PresenceDay[] = [];
  const workdayReads: number[] = [];
  const workdayWrites: number[] = [];
  const app = createApp({
    repository: {
      findUser: async (fingerprint) => {
        lookups.push(fingerprint.toString("hex"));
        return users.get(fingerprint.toString("hex")) ?? null;
      },
      readDays: async (user, from, to) => {
        reads.push([from, to]);
        return [...rows.get(user)!.values()];
      },
      writeDay: async (user, day) => {
        writes.push(day);
        rows.get(user)!.set(day.jour, day);
      },
      readWorkday: async (user) => {
        workdayReads.push(user);
        return workdays.get(user) ?? 510;
      },
      writeWorkday: async (user, minutes) => {
        workdayWrites.push(minutes);
        workdays.set(user, minutes);
      },
    },
  });
  return { app, lookups, reads, writes, workdayReads, workdayWrites };
}

/**
 * Envoie `body` en `PUT` sur `path`, avec le jeton de A par défaut : un texte tel quel, toute
 * autre valeur encodée en JSON.
 */
function put(
  app: App,
  path: string,
  body: unknown,
  headers: Record<string, string> = AUTHORIZED,
) {
  return app.request(path, {
    method: "PUT",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** Lit les journées de la semaine du lundi `monday` par `GET /semaines/:lundi`, en A par défaut. */
async function weekOf(
  app: App,
  monday: string,
  headers: Record<string, string> = AUTHORIZED,
): Promise<PresenceDay[]> {
  const response = await app.request(`/semaines/${monday}`, { headers });
  return response.json();
}

/** Lit les réglages de l'utilisateur par `GET /reglages`, en A par défaut. */
async function settingsOf(
  app: App,
  headers: Record<string, string> = AUTHORIZED,
): Promise<{ journee: number }> {
  const response = await app.request("/reglages", { headers });
  return response.json();
}

/** Les heures d'une journée complète, valides. */
const FULL_DAY = { arrivee: "08:30", depart: "17:00" };

describe("garde du jeton", () => {
  // Les critères « API, garde » de l'issue #68 : chaque refus, sur chaque route.
  describe.each([
    ["sans en-tête Authorization", {}],
    ["avec un autre schéma que Bearer", { Authorization: `Basic ${TOKEN_A}` }],
    ["avec un jeton dont aucune empreinte n'est en base", bearer("inconnu")],
  ])("%s", (_, headers) => {
    it.each([
      ["GET /semaines/2026-11-30", "/semaines/2026-11-30", {}],
      [
        "PUT /jours/2026-12-01",
        "/jours/2026-12-01",
        { method: "PUT", body: JSON.stringify(FULL_DAY) },
      ],
      ["GET /reglages", "/reglages", {}],
      [
        "PUT /reglages",
        "/reglages",
        { method: "PUT", body: JSON.stringify({ journee: 420 }) },
      ],
      ["une route inconnue", "/inconnue", {}],
    ])(
      "rend 401 sur %s, sans lire ni écrire les présences ni la journée de travail",
      async (_, path, init) => {
        const { app, reads, writes, workdayReads, workdayWrites } = appWith();
        const response = await app.request(path, { ...init, headers });
        expect(response.status).toBe(401);
        expect(response.headers.get("WWW-Authenticate")).toBe("Bearer");
        expect({ reads, writes, workdayReads, workdayWrites }).toEqual({
          reads: [],
          writes: [],
          workdayReads: [],
          workdayWrites: [],
        });
      },
    );
  });

  it.each([
    ["avec Bearer sans valeur", { Authorization: "Bearer" }],
    ["avec le jeton sans schéma", { Authorization: TOKEN_A }],
    ["avec le schéma en minuscules", { Authorization: `bearer ${TOKEN_A}` }],
    ["avec deux espaces", { Authorization: `Bearer  ${TOKEN_A}` }],
    ["avec une espace dans le jeton", { Authorization: `Bearer ${TOKEN_A} x` }],
  ])("rend 401 %s, sans chercher d'utilisateur", async (_, headers) => {
    const { app, lookups } = appWith();
    const response = await app.request("/semaines/2026-11-16", { headers });
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toBe("Bearer");
    expect(lookups).toEqual([]);
  });

  it("cherche l'utilisateur par l'empreinte SHA-256 du jeton reçu", async () => {
    const { app, lookups } = appWith();
    await app.request("/semaines/2026-11-16", { headers: bearer("inconnu") });
    expect(lookups).toEqual([
      // SHA-256 de « inconnu » en UTF-8, calculée hors du test (`sha256sum`, puis `hashlib`).
      "d5b7f78a77e704ed2d3ec3780a2cc255c3f8cf182a784d8b03a61033638941fd",
    ]);
  });

  it("rend 401 sans jeton avant de valider le lundi", async () => {
    const response = await appWith().app.request("/semaines/2026-11-17");
    expect(response.status).toBe(401);
  });

  it("laisse passer un jeton connu : une route inconnue rend alors 404", async () => {
    const response = await appWith().app.request("/inconnue", {
      headers: AUTHORIZED,
    });
    expect(response.status).toBe(404);
  });
});

describe("séparation des utilisateurs", () => {
  /** Les heures que A, puis B, écrivent le mardi 2026-12-01. */
  const HOURS_A = { arrivee: "08:00", depart: "16:30" };
  const HOURS_B = { arrivee: "09:15", depart: "17:45" };

  /** Le mardi 2026-12-01 tel que `GET /semaines/2026-11-30` le rend au porteur du jeton. */
  async function tuesdayOf(app: App, token: string) {
    const week = await weekOf(app, "2026-11-30", bearer(token));
    return week.find(({ jour }) => jour === "2026-12-01");
  }

  it.each([
    ["A", "B", TOKEN_A, TOKEN_B],
    ["B", "A", TOKEN_B, TOKEN_A],
  ])(
    "un PUT /jours/2026-12-01 de %s ne change pas ce que GET /semaines/2026-11-30 rend à %s",
    async (_, __, writer, reader) => {
      const { app } = appWith();
      expect(
        (await put(app, "/jours/2026-12-01", HOURS_A, bearer(writer))).status,
      ).toBe(204);
      expect(await tuesdayOf(app, reader)).toEqual({
        jour: "2026-12-01",
        arrivee: null,
        depart: null,
      });
      expect(await tuesdayOf(app, writer)).toEqual({
        jour: "2026-12-01",
        ...HOURS_A,
      });
    },
  );

  it("un PUT de B sur le jour déjà écrit par A ne change pas ce que lit A", async () => {
    const { app } = appWith();
    await put(app, "/jours/2026-12-01", HOURS_A, bearer(TOKEN_A));
    expect(
      (await put(app, "/jours/2026-12-01", HOURS_B, bearer(TOKEN_B))).status,
    ).toBe(204);
    expect(await tuesdayOf(app, TOKEN_A)).toEqual({
      jour: "2026-12-01",
      ...HOURS_A,
    });
    expect(await tuesdayOf(app, TOKEN_B)).toEqual({
      jour: "2026-12-01",
      ...HOURS_B,
    });
  });

  it.each([
    ["A", "B", TOKEN_A, TOKEN_B],
    ["B", "A", TOKEN_B, TOKEN_A],
  ])(
    "un PUT /reglages de %s à 420 minutes laisse GET /reglages rendre 510 à %s",
    async (_, __, writer, reader) => {
      const { app } = appWith();
      expect(
        (await put(app, "/reglages", { journee: 420 }, bearer(writer))).status,
      ).toBe(204);
      expect(await settingsOf(app, bearer(reader))).toEqual({ journee: 510 });
      expect(await settingsOf(app, bearer(writer))).toEqual({ journee: 420 });
    },
  );
});

describe("GET /semaines/:lundi", () => {
  it.each([
    ["2026-11-17", "un mardi"],
    ["2026-02-30", "une date impossible"],
    ["16-11-2026", "une date hors format AAAA-MM-JJ"],
  ])("rend 400 pour %s, %s", async (lundi) => {
    const response = await appWith().app.request(`/semaines/${lundi}`, {
      headers: AUTHORIZED,
    });
    expect(response.status).toBe(400);
  });

  it("rend 7 journées, du 2026-11-16 au 2026-11-22 dans l'ordre, à null sans ligne", async () => {
    const { app } = appWith([
      { jour: "2026-11-16", arrivee: "08:12", depart: "15:54" },
      { jour: "2026-11-18", arrivee: "08:00", depart: null },
      { jour: "2026-11-21", arrivee: "09:00", depart: "11:00" },
    ]);
    const response = await app.request("/semaines/2026-11-16", {
      headers: AUTHORIZED,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([
      { jour: "2026-11-16", arrivee: "08:12", depart: "15:54" },
      { jour: "2026-11-17", arrivee: null, depart: null },
      { jour: "2026-11-18", arrivee: "08:00", depart: null },
      { jour: "2026-11-19", arrivee: null, depart: null },
      { jour: "2026-11-20", arrivee: null, depart: null },
      { jour: "2026-11-21", arrivee: "09:00", depart: "11:00" },
      { jour: "2026-11-22", arrivee: null, depart: null },
    ]);
  });

  it("lit le dépôt du lundi au dimanche de la semaine demandée", async () => {
    const { app, reads } = appWith();
    await app.request("/semaines/2026-11-16", { headers: AUTHORIZED });
    expect(reads).toEqual([["2026-11-16", "2026-11-22"]]);
  });
});

describe("PUT /jours/:date", () => {
  it.each([
    ["complète", FULL_DAY],
    ["au départ seul", { arrivee: null, depart: "17:00" }],
  ])("crée une journée %s, que la semaine rend ensuite", async (_, hours) => {
    const { app } = appWith();
    const response = await put(app, "/jours/2026-11-18", hours);
    expect(response.status).toBe(204);
    expect(await weekOf(app, "2026-11-16")).toContainEqual({
      jour: "2026-11-18",
      ...hours,
    });
  });

  it("ignore les clés en plus des deux heures", async () => {
    const { app, writes } = appWith();
    const response = await put(app, "/jours/2026-11-18", {
      ...FULL_DAY,
      note: "x",
    });
    expect(response.status).toBe(204);
    expect(writes).toEqual([{ jour: "2026-11-18", ...FULL_DAY }]);
  });

  it("rend le même état quand le même PUT est rejoué", async () => {
    const { app } = appWith();
    expect((await put(app, "/jours/2026-11-18", FULL_DAY)).status).toBe(204);
    const once = await weekOf(app, "2026-11-16");
    expect((await put(app, "/jours/2026-11-18", FULL_DAY)).status).toBe(204);
    expect(await weekOf(app, "2026-11-16")).toEqual(once);
  });

  it("vide un jour rempli quand les deux heures sont null", async () => {
    const { app } = appWith([{ jour: "2026-11-18", ...FULL_DAY }]);
    const response = await put(app, "/jours/2026-11-18", {
      arrivee: null,
      depart: null,
    });
    expect(response.status).toBe(204);
    expect(await weekOf(app, "2026-11-16")).toContainEqual({
      jour: "2026-11-18",
      arrivee: null,
      depart: null,
    });
  });

  it.each([
    ["une date impossible", "2026-02-30", FULL_DAY],
    ["un corps non JSON", "2026-11-18", "arrivee=08:30&depart=17:00"],
    ["un corps null", "2026-11-18", null],
    ["un corps sans clé arrivee", "2026-11-18", { depart: "17:00" }],
    ["un corps sans clé depart", "2026-11-18", { arrivee: "08:30" }],
    [
      "une arrivée sur un chiffre",
      "2026-11-18",
      { ...FULL_DAY, arrivee: "8:30" },
    ],
    ["un départ à 24:00", "2026-11-18", { ...FULL_DAY, depart: "24:00" }],
    ["une arrivée en nombre", "2026-11-18", { arrivee: 830, depart: null }],
    ["un départ en nombre", "2026-11-18", { arrivee: null, depart: 1700 }],
    [
      "une arrivée en tableau",
      "2026-11-18",
      { arrivee: ["08:30"], depart: null },
    ],
    [
      "un départ égal à l'arrivée",
      "2026-11-18",
      { arrivee: "09:00", depart: "09:00" },
    ],
    [
      "un départ avant l'arrivée",
      "2026-11-18",
      { arrivee: "10:00", depart: "09:00" },
    ],
  ])("rend 400 pour %s, sans rien écrire", async (_, date, body) => {
    const { app, writes } = appWith();
    const response = await put(app, `/jours/${date}`, body);
    expect(response.status).toBe(400);
    expect(writes).toEqual([]);
  });

  it("contrôle la date avant de lire le corps", async () => {
    const response = await put(
      appWith().app,
      "/jours/2026-02-30",
      "pas du json",
    );
    expect(await response.text()).toBe(
      "date invalide : attendu une date AAAA-MM-JJ",
    );
  });

  it.each([
    "2026-11-16",
    "2026-11-17",
    "2026-11-18",
    "2026-11-19",
    "2026-11-20",
    "2026-11-21",
    "2026-11-22",
  ])(
    "écrit une arrivée le %s, quel que soit le jour de la semaine",
    async (jour) => {
      const { app, writes } = appWith();
      const hours = { arrivee: "09:00", depart: null };
      const response = await put(app, `/jours/${jour}`, hours);
      expect(response.status).toBe(204);
      expect(writes).toEqual([{ jour, ...hours }]);
    },
  );
});

describe("GET /reglages", () => {
  it("rend 200 et la journée de travail de l'utilisateur du jeton, en minutes", async () => {
    const { app, workdayReads } = appWith();
    const response = await app.request("/reglages", {
      headers: bearer(TOKEN_B),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ journee: 510 });
    expect(workdayReads).toEqual([2]);
  });
});

describe("PUT /reglages", () => {
  it.each([
    ["une journée d'une minute", { journee: 1 }, 1],
    ["une journée de 24 h", { journee: 1440 }, 1440],
    [
      "une journée de 7 h 00, sans ses clés en plus",
      { journee: 420, note: "x" },
      420,
    ],
  ])(
    "remplace la journée par %s et rend 204 sans corps",
    async (_, body, journee) => {
      const { app, workdayWrites } = appWith();
      const response = await put(app, "/reglages", body);
      expect([response.status, await response.text()]).toEqual([204, ""]);
      expect(workdayWrites).toEqual([journee]);
    },
  );

  it.each([
    ["une journée de 0 minute", { journee: 0 }],
    ["une journée de 1441 minutes", { journee: 1441 }],
    ["une journée décimale", { journee: 7.5 }],
    ["une journée en texte", { journee: "420" }],
    ["une journée null", { journee: null }],
    ["un corps sans clé journee", {}],
    ["un corps null", null],
    ["un corps qui n'est qu'un nombre", 420],
    ["un corps non JSON", "journee=420"],
  ])("rend 400 pour %s, sans rien écrire", async (_, body) => {
    const { app, workdayWrites } = appWith();
    const response = await put(app, "/reglages", body);
    expect(response.status).toBe(400);
    expect(workdayWrites).toEqual([]);
  });
});
