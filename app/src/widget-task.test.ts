import { emptyDay, type PresenceDay, weekDates } from "@badge-mie/week";
import { describe, expect, it } from "vitest";
import { ServerUnreachableError, TokenRejectedError } from "./api";
import { type DeviceStorage, openSpace } from "./local-space";
import { memoryStorage, sha256, storageHolding } from "./memory-storage";
import { createSendQueue, readPendingDays } from "./send-queue";
import {
  PHASE_MS,
  showPhase,
  type WidgetModel,
  type WidgetPhase,
} from "./widget";
import {
  PHASE_KEY,
  PUNCH_CLICK,
  readPhase,
  runWidgetTask,
  SEND_WAIT_MS,
  type WidgetTaskDependencies,
} from "./widget-task";
import {
  type KeyValueStorage,
  loadWeek,
  saveDay,
  type WeekView,
} from "./week-store";

/** Le jeton du coffre, sauf mention contraire. */
const TOKEN = "jeton-de-test";

/** Le mercredi 25 novembre 2026 à 08:52:40, l'instant du toucher du critère « Pointage ». */
const TAP = new Date(2026, 10, 25, 8, 52, 40);

/** La date de `TAP`, et le lundi de sa semaine. */
const DATE = "2026-11-25";
const MONDAY = "2026-11-23";

/** La journée de `TAP` après le pointage de son arrivée. */
const ARRIVAL: PresenceDay = { jour: DATE, arrivee: "08:52", depart: null };

/** La journée de `TAP`, terminée. */
const FINISHED: PresenceDay = { jour: DATE, arrivee: "08:52", depart: "17:30" };

/** L'instant `ms` millisecondes après `instant`. */
function after(instant: Date, ms: number): Date {
  return new Date(instant.getTime() + ms);
}

/** Un envoi, ou une lecture, sans réseau. */
async function unreachable(): Promise<never> {
  throw new ServerUnreachableError();
}

/** La somme des attentes, en millisecondes. */
function total(waits: number[]): number {
  return waits.reduce((sum, ms) => sum + ms, 0);
}

/**
 * Le gestionnaire et ses faux : un stockage en mémoire, l'espace de chaque jeton tel que l'ouvre
 * l'app, un coffre qui tient `token`, un envoi qui passe par `send`, une horloge réglée sur `TAP`,
 * que seule une attente avance, de sa durée, en rendant la main à la tâche suivante, et un dessin
 * qui garde chaque modèle avec le texte de la phase rangée à cet instant. `space()` rend l'espace
 * de {@link TOKEN}, celui où l'écran de la semaine range sa File d'envoi et ses semaines.
 */
function harness({
  token = TOKEN,
  send = async () => {},
}: {
  token?: string | null;
  send?: (day: PresenceDay) => Promise<void>;
} = {}) {
  const memory = memoryStorage();
  // Le texte de la phase rangée, suivi à chaque écriture, sans attendre le stockage.
  let phaseText: string | null = null;
  const storage: DeviceStorage = {
    ...memory,
    setItem: async (key, value) => {
      if (key === PHASE_KEY) phaseText = value;
      await memory.setItem(key, value);
    },
  };
  const space = (of: string) => openSpace(storage, of, sha256);
  const drawn: WidgetModel[] = [];
  const phaseAtDraw: (string | null)[] = [];
  const sent: PresenceDay[] = [];
  const waits: number[] = [];
  const clock = { now: TAP };
  let vault = token;
  const deps: WidgetTaskDependencies = {
    storage,
    readToken: async () => vault,
    space,
    clearToken: async () => {
      vault = null;
    },
    send: async (_, day) => {
      sent.push(day);
      await send(day);
    },
    now: () => clock.now,
    wait: (ms) => {
      waits.push(ms);
      clock.now = after(clock.now, ms);
      return new Promise((resolve) => setTimeout(resolve, 0));
    },
    draw: (model) => {
      drawn.push(model);
      phaseAtDraw.push(phaseText);
    },
  };
  return {
    storage,
    space: () => space(TOKEN),
    deps,
    clock,
    drawn,
    phaseAtDraw,
    sent,
    waits,
    vault: () => vault,
    labels: () => drawn.map((model) => model.button.label),
  };
}

/** Un toucher sur le bouton de pointage. */
function tap(deps: WidgetTaskDependencies): Promise<void> {
  return runWidgetTask(
    { widgetAction: "WIDGET_CLICK", clickAction: PUNCH_CLICK },
    deps,
  );
}

/** Range une phase du bouton, comme l'aurait fait un toucher précédent. */
function storePhase(storage: KeyValueStorage, phase: WidgetPhase | null) {
  return storage.setItem(PHASE_KEY, JSON.stringify(phase));
}

/** L'état armé affiché une seconde avant `TAP` : un toucher à `TAP` le confirme. */
const ARMED_BEFORE_TAP = showPhase("armed", after(TAP, -1000));

/** La semaine de `TAP` que montrerait l'app hors réseau. */
async function localView(storage: KeyValueStorage): Promise<WeekView> {
  let view: WeekView = { days: null, unreachable: true };
  await loadWeek(
    MONDAY,
    {
      storage,
      read: unreachable,
      pending: () => readPendingDays(storage),
    },
    (shown) => {
      view = shown;
    },
  );
  return view;
}

describe("runWidgetTask — dessin", () => {
  it.each(["WIDGET_ADDED", "WIDGET_UPDATE", "WIDGET_RESIZED"] as const)(
    "dessine sur %s l'arrivée 08:52, le départ vide et « Badger », depuis l'état local",
    async (widgetAction) => {
      const h = harness();
      await saveDay(await h.space(), ARRIVAL);

      await runWidgetTask({ widgetAction }, h.deps);

      expect(h.drawn).toEqual([
        {
          dot: "accent",
          arrival: "08:52",
          departure: "-",
          button: {
            label: "Badger",
            accessibilityLabel: "Pointer le départ",
            background: "accent",
            color: "accentInk",
            tap: "punch",
          },
        },
      ]);
    },
  );

  it("montre un jour que l'écran a mis en attente d'envoi pour ce jeton, pastille en attente", async () => {
    const h = harness();
    await createSendQueue({
      storage: await h.space(),
      send: unreachable,
    }).record(ARRIVAL);

    await runWidgetTask({ widgetAction: "WIDGET_UPDATE" }, h.deps);

    expect(h.drawn).toMatchObject([{ dot: "pending", arrival: "08:52" }]);
  });

  it("propose de pointer l'arrivée d'une semaine jamais vue, comme l'app hors réseau", async () => {
    const h = harness();

    await runWidgetTask({ widgetAction: "WIDGET_UPDATE" }, h.deps);

    expect(h.drawn).toMatchObject([
      { button: { accessibilityLabel: "Pointer l'arrivée", tap: "punch" } },
    ]);
  });

  it.each([
    ["sans jeton", async () => null],
    ["sur un coffre illisible", () => Promise.reject(new Error("coffre"))],
  ])("affiche « Ouvrir l'app » %s", async (_, readToken) => {
    const h = harness();
    h.deps.readToken = readToken;

    await runWidgetTask({ widgetAction: "WIDGET_UPDATE" }, h.deps);

    expect(h.drawn).toMatchObject([
      { button: { label: "Ouvrir l'app", tap: "openApp" } },
    ]);
  });

  it("dessine quand même sur un stockage illisible, comme une semaine jamais vue", async () => {
    const h = harness();
    const unreadable: DeviceStorage = {
      ...memoryStorage(),
      getItem: () => Promise.reject(new Error("stockage")),
      setItem: () => Promise.reject(new Error("stockage")),
    };
    h.deps.storage = unreadable;
    h.deps.space = (token) => openSpace(unreadable, token, sha256);

    await runWidgetTask({ widgetAction: "WIDGET_UPDATE" }, h.deps);

    expect(h.drawn).toMatchObject([
      {
        dot: "accent",
        button: { accessibilityLabel: "Pointer l'arrivée", tap: "punch" },
      },
    ]);
  });

  it("affiche « Ouvrir l'app », sans aucune heure, quand l'espace du jeton ne s'ouvre pas", async () => {
    const h = harness();
    await saveDay(await h.space(), ARRIVAL);
    h.deps.space = () => Promise.reject(new Error("reprise interrompue"));

    await runWidgetTask({ widgetAction: "WIDGET_UPDATE" }, h.deps);

    expect(h.drawn).toMatchObject([
      { arrival: "-", button: { label: "Ouvrir l'app", tap: "openApp" } },
    ]);
  });

  it("ne dessine rien quand le widget est retiré", async () => {
    const h = harness();

    await runWidgetTask({ widgetAction: "WIDGET_DELETED" }, h.deps);

    expect(h.drawn).toEqual([]);
  });
});

describe("runWidgetTask — espace du jeton", () => {
  /**
   * Range sous les clés fixes de l'ancienne version l'arrivée de `TAP`, en attente et dans sa
   * semaine.
   */
  async function storeLegacy(storage: KeyValueStorage): Promise<void> {
    await storage.setItem("file-envoi", JSON.stringify({ [DATE]: ARRIVAL }));
    await storage.setItem(
      "semaine:2026-11-23",
      JSON.stringify(
        weekDates(MONDAY).map((jour) =>
          jour === DATE ? ARRIVAL : emptyDay(jour),
        ),
      ),
    );
  }

  /** Le texte rangé sous chaque clé du stockage. */
  async function snapshot(storage: DeviceStorage) {
    const keys = await storage.getAllKeys();
    return Promise.all(
      keys.map(async (key) => [key, await storage.getItem(key)]),
    );
  }

  it("reprend au premier dessin les données de l'ancienne version, sous la clé du jeton du coffre", async () => {
    const h = harness();
    await storeLegacy(h.storage);

    await runWidgetTask({ widgetAction: "WIDGET_UPDATE" }, h.deps);

    expect({
      drawn: h.drawn.map(({ dot, arrival }) => ({ dot, arrival })),
      pending: await readPendingDays(await h.space()),
      legacy: [
        await h.storage.getItem("file-envoi"),
        await h.storage.getItem("semaine:2026-11-23"),
      ],
    }).toEqual({
      drawn: [{ dot: "pending", arrival: "08:52" }],
      pending: [ARRIVAL],
      legacy: [null, null],
    });
  });

  it("laisse le stockage tel quel sans jeton, et n'en montre aucune heure", async () => {
    const h = harness({ token: null });
    await storeLegacy(h.storage);
    const before = await snapshot(h.storage);

    await runWidgetTask({ widgetAction: "WIDGET_UPDATE" }, h.deps);

    expect({
      after: await snapshot(h.storage),
      arrival: h.drawn.map(({ arrival }) => arrival),
    }).toEqual({ after: before, arrival: ["-"] });
  });
});

describe("runWidgetTask — double toucher", () => {
  it("arme au premier toucher, puis revient seul à « Badger » au bout de 3 s", async () => {
    const h = harness();
    await saveDay(await h.space(), ARRIVAL);

    await tap(h.deps);

    const labels = h.labels();
    expect([
      new Set(labels.slice(0, -1)),
      labels.at(-1),
      total(h.waits),
      h.sent,
    ]).toEqual([new Set(["Confirmer"]), "Badger", PHASE_MS.armed, []]);
    expect(h.drawn[0]?.button.accessibilityLabel).toBe("Confirmer le départ");
    expect(await readPhase(h.storage)).toBeNull();
  });

  it("ne redessine l'état armé qu'au changement du chiffre, 3, 2, 1", async () => {
    const h = harness();
    const frames: [number, number | undefined][] = [];
    const draw = h.deps.draw;
    h.deps.draw = (model) => {
      draw(model);
      frames.push([
        h.clock.now.getTime() - TAP.getTime(),
        model.button.secondsLeft,
      ]);
    };

    await tap(h.deps);

    expect(frames).toEqual([
      [0, 3],
      [1000, 2],
      [2000, 1],
      [3000, undefined],
    ]);
  });

  it("pointe sur un second toucher 2,999 s après le dessin armé, même 3,499 s après le premier toucher", async () => {
    const h = harness();
    // Le dessin prend 500 ms : l'état armé s'affiche à `TAP` + 500 ms.
    const draw = h.deps.draw;
    h.deps.draw = (model) => {
      draw(model);
      h.clock.now = after(h.clock.now, 500);
    };
    const wait = h.deps.wait;
    let second: Promise<void> | undefined;
    h.deps.wait = async (ms) => {
      if (second === undefined) {
        h.clock.now = after(TAP, 500 + 2999);
        second = tap(h.deps);
        await second;
      }
      await wait(ms);
    };

    await tap(h.deps);

    expect(h.sent).toEqual([ARRIVAL]);
  });

  it("réarme sans pointer sur un toucher après l'expiration de l'état armé", async () => {
    const h = harness();
    await storePhase(h.storage, showPhase("armed", after(TAP, -3000)));

    await tap(h.deps);

    expect([h.labels()[0], h.sent]).toEqual(["Confirmer", []]);
  });

  it.each([30, 2500])(
    "revient au repos dès l'expiration de l'état armé, chaque dessin prenant %i ms",
    async (drawMs) => {
      const h = harness();
      const drawnAt: number[] = [];
      const draw = h.deps.draw;
      h.deps.draw = (model) => {
        draw(model);
        drawnAt.push(h.clock.now.getTime());
        h.clock.now = after(h.clock.now, drawMs);
      };

      await tap(h.deps);

      // L'état armé s'affiche à la fin de son premier dessin.
      const expiry = TAP.getTime() + drawMs + PHASE_MS.armed;
      const late = (drawnAt.at(-1) ?? Number.NaN) - expiry;
      expect([h.labels().at(-1), h.waits.every((ms) => ms >= 0)]).toEqual([
        "Badger",
        true,
      ]);
      expect(late).toBeGreaterThanOrEqual(0);
      expect(late).toBeLessThan(drawMs);
    },
  );

  it("pointe sur un second toucher pendant les cadres armés, qui ne se redessinent plus ensuite", async () => {
    const h = harness();
    const wait = h.deps.wait;
    let second: Promise<void> | undefined;
    h.deps.wait = async (ms) => {
      // L'envoi du pointage aboutit tout de suite : la relance qu'il attend n'avance pas l'horloge,
      // et l'état armé du premier toucher a encore des cadres à jouer.
      await wait(ms === SEND_WAIT_MS ? 0 : ms);
      if (second === undefined && h.waits.length === 1) {
        second = tap(h.deps);
        await second;
      }
    };

    await tap(h.deps);

    const labels = h.labels();
    const afterPunch = labels.slice(labels.indexOf("Badger"));
    expect([h.sent, afterPunch.includes("Confirmer")]).toEqual([
      [ARRIVAL],
      false,
    ]);
  });

  it("arrête ses cadres, sans revenir au repos, quand un autre toucher a rangé son propre état armé", async () => {
    const h = harness();
    const other = showPhase("armed", after(TAP, 450));
    const wait = h.deps.wait;
    h.deps.wait = async (ms) => {
      await wait(ms);
      if (h.waits.length === 2) await storePhase(h.storage, other);
    };

    await tap(h.deps);

    expect([h.labels(), await readPhase(h.storage)]).toEqual([
      Array(2).fill("Confirmer"),
      other,
    ]);
  });

  it.each([
    ["ne passe plus", 0],
    ["recule", -1000],
  ])(
    "borne ses cadres à la durée de l'état armé quand l'horloge %s, puis revient au repos",
    async (_, drift) => {
      const h = harness();
      h.deps.wait = (ms) => {
        h.waits.push(ms);
        h.clock.now = after(h.clock.now, drift);
        // Cède aux macrotâches : une boucle sans fin laisse partir le délai de Vitest et rougit.
        return new Promise((resolve) => setTimeout(resolve, 0));
      };

      await tap(h.deps);

      expect([
        total(h.waits) <= PHASE_MS.armed,
        h.labels().at(-1),
        await readPhase(h.storage),
      ]).toEqual([true, "Badger", null]);
    },
  );

  it("range la phase sous sa propre clé, sans toucher la File d'envoi ni l'état local", async () => {
    const h = harness();
    const space = await h.space();
    await createSendQueue({ storage: space, send: unreachable }).record(
      ARRIVAL,
    );
    const before = [await readPendingDays(space), await localView(space)];

    await tap(h.deps);

    expect([await readPendingDays(space), await localView(space)]).toEqual(
      before,
    );
  });
});

describe("runWidgetTask — pointage", () => {
  it("enregistre l'arrivée 08:52 de la journée du 2026-11-25, par la File d'envoi, sous la clé de l'écran pour ce jeton, comme un pointage de l'app", async () => {
    const h = harness({ send: unreachable });
    await storePhase(h.storage, ARMED_BEFORE_TAP);
    const app = memoryStorage();
    await createSendQueue({ storage: app, send: unreachable }).record(ARRIVAL);

    await tap(h.deps);

    const space = await h.space();
    expect([await readPendingDays(space), await localView(space)]).toEqual([
      await readPendingDays(app),
      await localView(app),
    ]);
    expect(await readPendingDays(space)).toEqual([ARRIVAL]);
  });

  it("redessine la pastille en attente après l'enregistrement, puis revenue à l'accent après l'envoi", async () => {
    const h = harness();
    await storePhase(h.storage, ARMED_BEFORE_TAP);

    await tap(h.deps);

    expect([h.sent, h.drawn.map(({ dot }) => dot)]).toEqual([
      [ARRIVAL],
      ["pending", "accent"],
    ]);
    expect(h.drawn.at(-1)).toMatchObject({
      arrival: "08:52",
      button: { accessibilityLabel: "Pointer le départ" },
    });
  });

  it("garde le jour en file sans réseau, pastille en attente", async () => {
    const h = harness({ send: unreachable });
    await storePhase(h.storage, ARMED_BEFORE_TAP);

    await tap(h.deps);

    expect([
      await readPendingDays(await h.space()),
      h.drawn.at(-1)?.dot,
    ]).toEqual([[ARRIVAL], "pending"]);
  });

  it("n'attend pas la relance au-delà de sa borne, et laisse le jour en file", async () => {
    const h = harness({ send: () => new Promise(() => {}) });
    await storePhase(h.storage, ARMED_BEFORE_TAP);

    await tap(h.deps);

    expect([h.waits, await readPendingDays(await h.space())]).toEqual([
      [SEND_WAIT_MS],
      [ARRIVAL],
    ]);
  });

  it("range le repos avant de redessiner : un troisième toucher dans la fenêtre réarme sans pointer", async () => {
    const h = harness();
    await storePhase(h.storage, ARMED_BEFORE_TAP);

    await tap(h.deps);
    h.clock.now = after(TAP, 1000);
    await tap(h.deps);

    expect([h.phaseAtDraw[0], h.sent, h.labels().at(-2)]).toEqual([
      "null",
      [ARRIVAL],
      "Confirmer",
    ]);
  });

  it("refuse un départ à 08:52 sur une arrivée de 08:52 : aucune heure ne change, « Départ trop tôt » 3 s", async () => {
    const h = harness();
    const space = await h.space();
    await saveDay(space, ARRIVAL);
    await storePhase(h.storage, ARMED_BEFORE_TAP);

    await tap(h.deps);

    expect([h.labels(), h.waits, h.sent]).toEqual([
      ["Départ trop tôt", "Badger"],
      [PHASE_MS.refused],
      [],
    ]);
    expect([
      await readPendingDays(space),
      (await localView(space)).days?.find(({ jour }) => jour === DATE),
    ]).toEqual([[], ARRIVAL]);
  });

  it("efface le jeton refusé par le serveur, puis redessine « Ouvrir l'app »", async () => {
    const h = harness({
      send: async () => {
        throw new TokenRejectedError();
      },
    });
    await storePhase(h.storage, ARMED_BEFORE_TAP);

    await tap(h.deps);

    expect([h.vault(), h.drawn.at(-1)?.button.tap]).toEqual([null, "openApp"]);
  });

  it.each([
    [
      "sans jeton, effacé depuis le dernier dessin",
      null,
      ARRIVAL,
      "Ouvrir l'app",
    ],
    ["sur une journée terminée", TOKEN, FINISHED, "Journée terminée"],
  ])(
    "ne fait que redessiner, sans armer, sur un toucher %s",
    async (_, token, day, label) => {
      const h = harness({ token });
      await saveDay(await h.space(), day);

      await tap(h.deps);

      expect([h.labels(), h.waits, h.sent]).toEqual([[label], [], []]);
    },
  );
});

describe("readPhase — la phase rangée, frontière de confiance", () => {
  it("relit la phase rangée par un toucher", async () => {
    const phase = showPhase("refused", TAP);
    const storage = memoryStorage();
    await storePhase(storage, phase);

    expect(await readPhase(storage)).toEqual(phase);
  });

  it.each([
    ["absente", null],
    ["illisible", "{pas du JSON"],
    ["au repos", "null"],
    ["un nombre", "42"],
    ["un texte", '"armed"'],
    ["un tableau", "[]"],
    ["un objet vide", "{}"],
    ["d'une phase inconnue", '{"kind":"idle","shownAt":1,"id":"a"}'],
    ["d'une phase héritée", '{"kind":"toString","shownAt":1,"id":"a"}'],
    ["sans phase", '{"shownAt":1,"id":"a"}'],
    ["à l'instant en texte", '{"kind":"armed","shownAt":"1","id":"a"}'],
    ["à l'instant nul", '{"kind":"armed","shownAt":null,"id":"a"}'],
    ["à l'instant infini", '{"kind":"armed","shownAt":1e999,"id":"a"}'],
    ["sans instant", '{"kind":"armed","id":"a"}'],
    ["à l'identifiant nombre", '{"kind":"armed","shownAt":1,"id":7}'],
    ["sans identifiant", '{"kind":"armed","shownAt":1}'],
  ])("compte une phase rangée %s comme le repos", async (_, text) => {
    expect(await readPhase(storageHolding(text))).toBeNull();
  });

  it("compte un stockage illisible comme le repos", async () => {
    const storage = storageHolding(null);
    storage.getItem = () => Promise.reject(new Error("stockage"));

    expect(await readPhase(storage)).toBeNull();
  });
});
