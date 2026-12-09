import { describe, expect, it } from "vitest";
import { ServerUnreachableError, TokenRejectedError } from "./api";
import { openSpace } from "./local-space";
import { memoryStorage, sha256, storageHolding } from "./memory-storage";
import { loadWorkday, readCachedWorkday, saveWorkday } from "./settings-store";
import type { KeyValueStorage } from "./week-store";

/** Un stockage dont la lecture lève : le cache ne se lit pas. */
const UNREADABLE: KeyValueStorage = {
  getItem: async () => {
    throw new Error("stockage indisponible");
  },
  setItem: async () => {},
};

/** Un stockage en mémoire dont la lecture marche et l'écriture lève. */
function readOnlyStorage(): KeyValueStorage {
  return {
    getItem: memoryStorage().getItem,
    setItem: async () => {
      throw new Error("stockage plein");
    },
  };
}

/** Un stockage en mémoire dont le cache tient déjà la journée de 420 minutes. */
async function holding420(): Promise<KeyValueStorage> {
  const storage = memoryStorage();
  await loadWorkday({ storage, read: async () => 420 }, () => {});
  return storage;
}

/** Charge la journée et rend les valeurs affichées, dans l'ordre. */
async function shownBy(
  storage: KeyValueStorage,
  read: () => Promise<number>,
): Promise<number[]> {
  const shown: number[] = [];
  await loadWorkday({ storage, read }, (minutes) => shown.push(minutes));
  return shown;
}

describe("readCachedWorkday", () => {
  it.each([1, 420, 1440])(
    "rend la journée de %i minutes gardée en cache",
    async (journee) => {
      const storage = storageHolding(JSON.stringify({ journee }));
      expect(await readCachedWorkday(storage)).toBe(journee);
    },
  );

  it.each([
    ["absent", storageHolding(null)],
    ["qui n'est pas du JSON", storageHolding("{ pas du JSON")],
    ["null", storageHolding("null")],
    ["d'un nombre seul", storageHolding("420")],
    ["d'un tableau", storageHolding("[420]")],
    ["sans journée", storageHolding('{"jours":420}')],
    ["d'une journée en texte", storageHolding('{"journee":"420"}')],
    ["d'une journée de 0 minute", storageHolding('{"journee":0}')],
    ["d'une journée de 1441 minutes", storageHolding('{"journee":1441}')],
    ["d'une journée décimale", storageHolding('{"journee":420.5}')],
    ["qui ne se lit pas", UNREADABLE],
  ])(
    "rend la journée par défaut, 510 minutes, pour un cache %s",
    async (_, storage) => {
      expect(await readCachedWorkday(storage)).toBe(510);
    },
  );
});

describe("loadWorkday", () => {
  it("affiche la journée lue sur le serveur", async () => {
    expect(await shownBy(memoryStorage(), async () => 420)).toEqual([420]);
  });

  it("garde en cache la journée lue sur le serveur, pour l'ouverture suivante", async () => {
    const storage = memoryStorage();
    await shownBy(storage, async () => 420);

    expect(await readCachedWorkday(storage)).toBe(420);
  });

  it.each([
    ["le serveur injoignable", new ServerUnreachableError()],
    ["une autre panne de lecture", new Error("panne")],
  ])("n'affiche rien et garde le cache, %s, sans lever", async (_, error) => {
    const storage = await holding420();

    const shown = await shownBy(storage, async () => {
      throw error;
    });

    expect([shown, await readCachedWorkday(storage)]).toEqual([[], 420]);
  });

  it("lève TokenRejectedError quand le serveur refuse le jeton, sans rien afficher ni toucher au cache", async () => {
    const storage = await holding420();
    const shown: number[] = [];

    const loaded = loadWorkday(
      {
        storage,
        read: async () => {
          throw new TokenRejectedError();
        },
      },
      (minutes) => shown.push(minutes),
    );

    await expect(loaded).rejects.toThrow(TokenRejectedError);
    expect([shown, await readCachedWorkday(storage)]).toEqual([[], 420]);
  });

  it("affiche la journée lue sur le serveur même quand le cache ne s'écrit pas", async () => {
    expect(await shownBy(readOnlyStorage(), async () => 420)).toEqual([420]);
  });
});

describe("une lecture qui croise un enregistrement", () => {
  /** Une promesse à résoudre de l'extérieur : une réponse du serveur qui attend. */
  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((onResolve, onReject) => {
      resolve = onResolve;
      reject = onReject;
    });
    return { promise, resolve, reject };
  }

  /**
   * Lance une lecture de la journée qui attend sa réponse, au moment que dit `start` par rapport à
   * l'enregistrement de 420 minutes, puis rend la journée de 510 minutes à la lecture une fois
   * l'enregistrement conclu comme le dit `outcome`.
   *
   * @returns Les valeurs affichées et la journée en cache, une fois la lecture conclue.
   */
  async function crossing(
    start: "avant" | "pendant",
    outcome: "réussi" | "refusé",
  ): Promise<[number[], number]> {
    const storage = memoryStorage();
    const reading = deferred<number>();
    const writing = deferred<void>();
    const shown: number[] = [];
    const load = () =>
      loadWorkday({ storage, read: () => reading.promise }, (minutes) =>
        shown.push(minutes),
      );

    const earlyLoad = start === "avant" ? load() : null;
    const saved = saveWorkday(
      { storage, write: () => writing.promise },
      420,
    ).catch(() => {});
    const loading = earlyLoad ?? load();
    if (outcome === "réussi") writing.resolve();
    else writing.reject(new ServerUnreachableError());
    await saved;
    reading.resolve(510);
    await loading;

    return [shown, await readCachedWorkday(storage)];
  }

  it.each(["avant", "pendant"] as const)(
    "n'affiche ni ne garde la journée d'une lecture partie %s un enregistrement réussi et revenue après lui",
    async (start) => {
      expect(await crossing(start, "réussi")).toEqual([[], 420]);
    },
  );

  it("affiche et garde la journée lue quand l'enregistrement croisé est refusé : seule la valeur du serveur est crue", async () => {
    expect(await crossing("avant", "refusé")).toEqual([[510], 510]);
  });

  it("affiche la journée d'une lecture croisée par l'enregistrement réussi d'un autre espace", async () => {
    const reading = deferred<number>();
    const shown: number[] = [];
    const loading = loadWorkday(
      { storage: memoryStorage(), read: () => reading.promise },
      (minutes) => shown.push(minutes),
    );

    await saveWorkday({ storage: memoryStorage(), write: async () => {} }, 420);
    reading.resolve(510);
    await loading;

    expect(shown).toEqual([510]);
  });

  it("affiche la journée d'une lecture partie après un enregistrement réussi", async () => {
    const storage = memoryStorage();
    await saveWorkday({ storage, write: async () => {} }, 420);

    expect(await shownBy(storage, async () => 480)).toEqual([480]);
  });
});

describe("saveWorkday", () => {
  it("écrit la journée sur le serveur, puis la garde en cache", async () => {
    const storage = memoryStorage();
    const written: number[] = [];

    await saveWorkday(
      { storage, write: async (minutes) => void written.push(minutes) },
      420,
    );

    expect([written, await readCachedWorkday(storage)]).toEqual([[420], 420]);
  });

  it.each([
    ["le serveur injoignable", new ServerUnreachableError()],
    ["le jeton refusé", new TokenRejectedError()],
  ])(
    "lève l'erreur de l'écriture, %s, et garde le cache tel quel",
    async (_, error) => {
      const storage = await holding420();

      const saved = saveWorkday(
        {
          storage,
          write: async () => {
            throw error;
          },
        },
        300,
      );

      await expect(saved).rejects.toBe(error);
      expect(await readCachedWorkday(storage)).toBe(420);
    },
  );

  it("réussit quand le cache ne s'écrit pas, la journée écrite sur le serveur", async () => {
    const written: number[] = [];

    const saved = saveWorkday(
      {
        storage: readOnlyStorage(),
        write: async (minutes) => void written.push(minutes),
      },
      420,
    );

    await expect(saved).resolves.toBeUndefined();
    expect(written).toEqual([420]);
  });
});

describe("le cache de la journée, séparé par jeton", () => {
  it("ne rend pas au jeton B la journée gardée pour le jeton A", async () => {
    const device = memoryStorage();
    const spaceA = await openSpace(device, "jeton-de-A", sha256);
    const spaceB = await openSpace(device, "jeton-de-B", sha256);

    await shownBy(spaceA, async () => 420);

    expect([
      await readCachedWorkday(spaceA),
      await readCachedWorkday(spaceB),
    ]).toEqual([420, 510]);
  });
});
