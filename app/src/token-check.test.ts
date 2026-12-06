import { type PresenceDay, weekDates } from "@badge-mie/week";
import { describe, expect, it } from "vitest";
import { ServerUnreachableError, TokenRejectedError } from "./api";
import { openSpace } from "./local-space";
import { memoryStorage, sha256 } from "./memory-storage";
import { checkToken } from "./token-check";

const MONDAY = "2026-11-16";
const GOOD_TOKEN = "bon-jeton";
const WEEK: PresenceDay[] = weekDates(MONDAY).map((jour) => ({
  jour,
  arrivee: null,
  depart: null,
}));

/** Un serveur qui rend la semaine du lundi `MONDAY` au seul jeton `GOOD_TOKEN`. */
async function server(token: string, monday: string): Promise<PresenceDay[]> {
  if (token !== GOOD_TOKEN) throw new TokenRejectedError();
  if (monday !== MONDAY) throw new Error(`semaine inattendue : ${monday}`);
  return WEEK;
}

/**
 * Des enregistrements factices, qui gardent ce qu'on leur confie : les jetons du coffre, et la
 * semaine écrite dans l'espace local de chaque jeton.
 */
function recorder() {
  const saved = {
    tokens: [] as string[],
    weeks: new Map<string, PresenceDay[]>(),
  };
  return {
    saved,
    saveToken: async (token: string) => {
      saved.tokens.push(token);
    },
    space: async (token: string) => ({
      getItem: async () => null,
      setItem: async (_key: string, value: string) => {
        saved.weeks.set(token, JSON.parse(value));
      },
    }),
  };
}

describe("checkToken", () => {
  it("accepte un jeton que le serveur reconnaît, et enregistre le jeton et la semaine lue", async () => {
    const { saved, ...saves } = recorder();

    const outcome = await checkToken(GOOD_TOKEN, MONDAY, {
      read: server,
      ...saves,
    });

    expect({ outcome, saved }).toEqual({
      outcome: "accepted",
      saved: { tokens: [GOOD_TOKEN], weeks: new Map([[GOOD_TOKEN, WEEK]]) },
    });
  });

  it("refuse un jeton que le serveur rejette, sans rien enregistrer", async () => {
    const { saved, ...saves } = recorder();

    const outcome = await checkToken("mauvais-jeton", MONDAY, {
      read: server,
      ...saves,
    });

    expect({ outcome, saved }).toEqual({
      outcome: "rejected",
      saved: { tokens: [], weeks: new Map() },
    });
  });

  it("signale un serveur injoignable, sans rien enregistrer", async () => {
    const { saved, ...saves } = recorder();

    const outcome = await checkToken(GOOD_TOKEN, MONDAY, {
      read: async () => {
        throw new ServerUnreachableError();
      },
      ...saves,
    });

    expect({ outcome, saved }).toEqual({
      outcome: "unreachable",
      saved: { tokens: [], weeks: new Map() },
    });
  });

  it.each([
    [
      "la semaine lue ne peut pas l'être",
      async () => ({
        getItem: async () => null,
        setItem: () => Promise.reject(new Error("stockage plein")),
      }),
    ],
    [
      "l'espace du jeton ne s'ouvre pas",
      () => Promise.reject(new Error("reprise interrompue")),
    ],
  ])(
    "signale un serveur injoignable, sans enregistrer le jeton, quand %s",
    async (_, space) => {
      const { saved, saveToken } = recorder();

      const outcome = await checkToken(GOOD_TOKEN, MONDAY, {
        read: server,
        saveToken,
        space,
      });

      expect({ outcome, tokens: saved.tokens }).toEqual({
        outcome: "unreachable",
        tokens: [],
      });
    },
  );

  it("signale un serveur injoignable quand le coffre refuse le jeton", async () => {
    const { space } = recorder();

    const outcome = await checkToken(GOOD_TOKEN, MONDAY, {
      read: server,
      saveToken: async () => {
        throw new Error("coffre indisponible");
      },
      space,
    });

    expect(outcome).toBe("unreachable");
  });

  it("n'ouvre pas l'espace d'un jeton refusé : les données de l'ancienne version restent sous leurs clés", async () => {
    const { saveToken } = recorder();
    const device = memoryStorage();
    await device.setItem("file-envoi", "{}");

    await checkToken("mauvais-jeton", MONDAY, {
      read: server,
      saveToken,
      space: (token) => openSpace(device, token, sha256),
    });

    expect(await device.getAllKeys()).toEqual(["file-envoi"]);
  });

  it("signale un serveur injoignable sur toute autre panne de la lecture, sans rien enregistrer", async () => {
    const { saved, ...saves } = recorder();

    const outcome = await checkToken(GOOD_TOKEN, MONDAY, {
      read: async () => {
        throw new TypeError("panne inattendue");
      },
      ...saves,
    });

    expect({ outcome, saved }).toEqual({
      outcome: "unreachable",
      saved: { tokens: [], weeks: new Map() },
    });
  });
});
