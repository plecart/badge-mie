import { emptyDay, type PresenceDay, weekDates } from "@badge-mie/week";
import { describe, expect, it } from "vitest";
import { ServerUnreachableError } from "./api";
import { type DeviceStorage, openSpace } from "./local-space";
import { lateReadStorage, memoryStorage, sha256 } from "./memory-storage";
import { createSendQueue, readPendingDays } from "./send-queue";
import { checkToken } from "./token-check";
import { type KeyValueStorage, loadWeek } from "./week-store";

/** Le jeton de A, et son empreinte SHA-256 en hexadécimal. */
const TOKEN_A = "jeton-de-A";
const HEX_A =
  "4518ee418fe731cf7c927e37f31d2bfcb8bd9014b6e53dd52914deacd190e0bc";

/** Le jeton de B. */
const TOKEN_B = "jeton-de-B";

/** Le lundi de la semaine des pointages. */
const MONDAY = "2026-11-30";

/** La semaine du lundi 2026-11-30 sans aucun pointage, celle que le serveur connaît pour B. */
const EMPTY_WEEK = weekDates(MONDAY).map(emptyDay);

/** Le pointage de A du mardi 2026-12-01 à 08:00, semaine du lundi 2026-11-30. */
const A_DAY: PresenceDay = {
  jour: "2026-12-01",
  arrivee: "08:00",
  depart: null,
};

/** Un pointage du lendemain, le mercredi 2026-12-02. */
const WEDNESDAY: PresenceDay = {
  jour: "2026-12-02",
  arrivee: "07:45",
  depart: null,
};

/**
 * La semaine du lundi 2026-11-30 que rangeait l'ancienne version : le lundi envoyé, le mardi de A.
 */
const LEGACY_WEEK: PresenceDay[] = weekDates("2026-11-30").map((jour) =>
  jour === "2026-11-30"
    ? { jour, arrivee: "08:30", depart: "17:00" }
    : jour === A_DAY.jour
      ? A_DAY
      : emptyDay(jour),
);

/**
 * Un stockage tel que l'a laissé l'ancienne version, sous ses clés fixes : la File d'envoi, où le
 * pointage de A attend, la semaine du 2026-11-30, et la phase du widget.
 */
async function legacyDevice(): Promise<DeviceStorage> {
  const device = memoryStorage();
  await device.setItem("file-envoi", JSON.stringify({ [A_DAY.jour]: A_DAY }));
  await device.setItem("semaine:2026-11-30", JSON.stringify(LEGACY_WEEK));
  await device.setItem("phase-widget", "null");
  return device;
}

/**
 * Le même stockage, vu par un autre objet, dont la première opération `step` échoue : la reprise
 * s'arrête à cette étape, comme dans un processus arrêté.
 */
function interruptedAt(
  device: DeviceStorage,
  step: "setItem" | "removeItem",
): DeviceStorage {
  let failed = false;
  return {
    ...device,
    [step]: (key: string, value: string) => {
      if (failed) return device[step](key, value);
      failed = true;
      return Promise.reject(new Error("reprise interrompue"));
    },
  };
}

/** Un envoi, ou une lecture, sans réseau. */
async function unreachable(): Promise<never> {
  throw new ServerUnreachableError();
}

/** Les clés du stockage, par ordre alphabétique. */
async function keysOf(device: DeviceStorage): Promise<string[]> {
  return [...(await device.getAllKeys())].sort();
}

/** Les journées de la semaine du lundi 2026-11-30 que l'écran montre hors réseau. */
async function offlineWeek(
  space: KeyValueStorage,
): Promise<PresenceDay[] | null> {
  let days: PresenceDay[] | null = null;
  await loadWeek(
    "2026-11-30",
    {
      storage: space,
      read: unreachable,
      pending: () => readPendingDays(space),
    },
    (view) => {
      days = view.days;
    },
  );
  return days;
}

describe("openSpace — séparation par jeton", () => {
  it("range la File d'envoi et la semaine d'un jeton sous l'empreinte SHA-256 hexadécimale de ce jeton", async () => {
    const device = memoryStorage();
    const space = await openSpace(device, TOKEN_A, sha256);

    await createSendQueue({ storage: space, send: unreachable }).record(A_DAY);

    expect(await keysOf(device)).toEqual([
      `espace:${HEX_A}:file-envoi`,
      `espace:${HEX_A}:semaine:2026-11-30`,
    ]);
  });

  it("n'écrase pas un pointage du widget pendant la sortie d'un jour envoyé par l'app, chacun ayant ouvert l'espace du même jeton", async () => {
    // Le processus de l'app vivant, l'app et son widget tournent dans le même contexte JS, et
    // chacun ouvre l'espace du jeton du coffre (`writesByStorage` de `./send-queue`).
    const device = lateReadStorage();
    const widget = createSendQueue({
      storage: await openSpace(device, TOKEN_A, sha256),
      send: unreachable,
    });
    const recorded: Promise<void>[] = [];
    const app = createSendQueue({
      storage: await openSpace(device, TOKEN_A, sha256),
      send: async (day) => {
        if (day.jour === WEDNESDAY.jour) throw new ServerUnreachableError();
        recorded.push(widget.record(WEDNESDAY));
      },
    });

    await app.record(A_DAY);
    await app.flush();
    await Promise.all(recorded);
    await app.flush();

    expect(await app.pendingDays()).toEqual([WEDNESDAY]);
  });

  it("n'affiche ni n'envoie avec le jeton B le pointage de A en attente, qui reste sous la clé de A", async () => {
    const device = memoryStorage();
    const space = (token: string) => openSpace(device, token, sha256);
    await createSendQueue({
      storage: await space(TOKEN_A),
      send: unreachable,
    }).record(A_DAY);

    // Le jeton B est saisi : le serveur le reconnaît, sans aucun pointage.
    const read = async () => EMPTY_WEEK;
    await checkToken(TOKEN_B, MONDAY, {
      read,
      saveToken: async () => {},
      space,
    });
    // L'écran de la semaine de B s'ouvre : il charge la semaine, et relance sa File d'envoi.
    const storage = await space(TOKEN_B);
    const sentWithB: PresenceDay[] = [];
    const queue = createSendQueue({
      storage,
      send: async (day) => {
        sentWithB.push(day);
      },
    });
    const tuesday: (string | null | undefined)[] = [];
    await loadWeek(
      MONDAY,
      { storage, read, pending: queue.pendingDays },
      ({ days }) =>
        tuesday.push(days?.find(({ jour }) => jour === A_DAY.jour)?.arrivee),
    );
    await queue.flush();

    expect({
      tuesday,
      sentWithB,
      pendingOfA: await readPendingDays(await space(TOKEN_A)),
    }).toEqual({ tuesday: [null, null], sentWithB: [], pendingOfA: [A_DAY] });
  });

  it("ne range la valeur du jeton ni dans une clé ni dans une valeur, après saisie, pointage et envoi", async () => {
    const device = memoryStorage();
    const space = (token: string) => openSpace(device, token, sha256);
    await checkToken(TOKEN_A, MONDAY, {
      read: async () => EMPTY_WEEK,
      saveToken: async () => {},
      space,
    });
    const queue = createSendQueue({
      storage: await space(TOKEN_A),
      send: async () => {},
    });
    await queue.record(A_DAY);
    await queue.flush();

    const keys = await device.getAllKeys();
    const values = await Promise.all(keys.map((key) => device.getItem(key)));
    // La semaine et la file, vide après l'envoi : le relevé porte sur ce que rangent les trois
    // gestes.
    expect(keys).toHaveLength(2);
    expect(
      [...keys, ...values].filter((text) => text?.includes(TOKEN_A)),
    ).toEqual([]);
  });
});

describe("openSpace — reprise des anciennes clés", () => {
  /** Ce que lit l'espace de A une fois la reprise faite, et les clés du stockage. */
  const ADOPTED = {
    pending: [A_DAY],
    week: LEGACY_WEEK,
    keys: [
      `espace:${HEX_A}:file-envoi`,
      `espace:${HEX_A}:semaine:2026-11-30`,
      "phase-widget",
    ],
  };

  /** Ce que lit l'espace, et les clés du stockage. */
  async function stateOf(device: DeviceStorage, space: KeyValueStorage) {
    return {
      pending: await readPendingDays(space),
      week: await offlineWeek(space),
      keys: await keysOf(device),
    };
  }

  it("range sous la clé du jeton la File d'envoi et la semaine de l'ancienne version, dont les clés fixes disparaissent", async () => {
    const device = await legacyDevice();

    const space = await openSpace(device, TOKEN_A, sha256);

    expect(await stateOf(device, space)).toEqual(ADOPTED);
  });

  it.each([
    ["terminée", null],
    ["interrompue avant d'écrire l'espace", "setItem"],
    ["interrompue avant de retirer les anciennes clés", "removeItem"],
  ] as const)(
    "rejouée après une reprise %s, laisse le même état, le pointage une seule fois en file",
    async (_, step) => {
      const device = await legacyDevice();
      // Chaque processus ouvre l'espace par son propre objet, sur le même stockage.
      const first = step === null ? { ...device } : interruptedAt(device, step);
      await openSpace(first, TOKEN_A, sha256).catch(() => undefined);

      const space = await openSpace(device, TOKEN_A, sha256);

      expect(await stateOf(device, space)).toEqual(ADOPTED);
    },
  );

  it("ne reprend les anciennes clés qu'une fois, dans l'espace du premier jeton, quand deux jetons s'ouvrent ensemble", async () => {
    // Chaque lecture rend la main avant de répondre : deux reprises liraient chacune l'ancienne
    // File d'envoi avant que l'une la retire.
    const device = lateReadStorage();
    await device.setItem("file-envoi", JSON.stringify({ [A_DAY.jour]: A_DAY }));

    const [spaceOfA, spaceOfB] = await Promise.all([
      openSpace(device, TOKEN_A, sha256),
      openSpace(device, TOKEN_B, sha256),
    ]);

    expect({
      pendingOfA: await readPendingDays(spaceOfA),
      pendingOfB: await readPendingDays(spaceOfB),
    }).toEqual({ pendingOfA: [A_DAY], pendingOfB: [] });
  });

  it("n'ouvre pas l'espace tant que la reprise échoue, et la retente à l'ouverture suivante", async () => {
    const device = await legacyDevice();
    const flaky = interruptedAt(device, "removeItem");

    await expect(openSpace(flaky, TOKEN_A, sha256)).rejects.toThrow(
      "reprise interrompue",
    );
    const space = await openSpace(flaky, TOKEN_A, sha256);

    expect(await stateOf(device, space)).toEqual(ADOPTED);
  });

  it("garde, jour par jour, ce que la File d'envoi de l'espace tient déjà sur celle de l'ancienne version", async () => {
    const corrected: PresenceDay = { ...A_DAY, arrivee: "08:05" };
    const device = memoryStorage();
    await device.setItem(
      "file-envoi",
      JSON.stringify({ [A_DAY.jour]: A_DAY, [WEDNESDAY.jour]: WEDNESDAY }),
    );
    await device.setItem(
      `espace:${HEX_A}:file-envoi`,
      JSON.stringify({ [A_DAY.jour]: corrected }),
    );

    const space = await openSpace(device, TOKEN_A, sha256);

    expect(await readPendingDays(space)).toEqual([corrected, WEDNESDAY]);
  });

  it("garde la semaine que l'espace tient déjà sur celle de l'ancienne version", async () => {
    const corrected = LEGACY_WEEK.map((day) =>
      day.jour === "2026-11-30" ? { ...day, depart: "17:15" } : day,
    );
    const device = await legacyDevice();
    await device.setItem(
      `espace:${HEX_A}:semaine:2026-11-30`,
      JSON.stringify(corrected),
    );

    const space = await openSpace(device, TOKEN_A, sha256);

    expect(await offlineWeek(space)).toEqual(corrected);
  });
});
