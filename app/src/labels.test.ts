import { emptyDay, type PresenceDay } from "@badge-mie/week";
import { describe, expect, it } from "vitest";
import {
  BACK_LABEL,
  CONFIRM_LABELS,
  DEPARTURE_TOO_EARLY,
  DURATION_LABEL,
  durationSpoken,
  durationText,
  editHint,
  editMessage,
  HOLD_HINT,
  HOLD_TO_PUNCH,
  loadingSpoken,
  OPEN_APP,
  pendingText,
  PUNCH_LABELS,
  punchMessage,
  REFUSAL_TEXTS,
  SAVED,
  SETTING_NOT_SAVED,
  SETTINGS_TITLE,
  TIME_LABELS,
  timeSpoken,
  totalSpoken,
  TOTAL_SLOT_TEMPLATE,
  totalText,
  weekHeaderLabel,
  weekOverline,
  weekTargetSentence,
  weekTargetText,
  WIDGET_CONFIRM,
  WIDGET_PUNCH_LABELS,
  WORKDAY_LABEL,
} from "./labels";
import type { TimeField } from "./punch";

describe("PUNCH_LABELS", () => {
  it.each([
    ["arrival", "Pointer l'arrivée"],
    ["departure", "Pointer le départ"],
    ["done", "Journée terminée"],
  ] as const)(
    "donne au bouton de pointage l'action %s sous le libellé « %s »",
    (action, label) => {
      expect(PUNCH_LABELS[action]).toBe(label);
    },
  );
});

describe("CONFIRM_LABELS", () => {
  it.each([
    ["arrival", "Confirmer l'arrivée"],
    ["departure", "Confirmer le départ"],
  ] as const)(
    "dit à TalkBack, sur le widget armé, l'action %s à confirmer par « %s »",
    (action, label) => {
      expect(CONFIRM_LABELS[action]).toBe(label);
    },
  );
});

describe("WIDGET_PUNCH_LABELS", () => {
  it.each([
    ["arrival", "Badger"],
    ["departure", "Badger"],
    ["done", "Journée terminée"],
  ] as const)(
    "affiche sur le bouton du widget l'action %s sous le libellé court « %s »",
    (action, label) => {
      expect(WIDGET_PUNCH_LABELS[action]).toBe(label);
    },
  );
});

describe("WIDGET_CONFIRM", () => {
  it("affiche sur le bouton du widget armé « Confirmer »", () => {
    expect(WIDGET_CONFIRM).toBe("Confirmer");
  });
});

describe("DEPARTURE_TOO_EARLY", () => {
  it("dit sur le bouton du widget un départ refusé", () => {
    expect(DEPARTURE_TOO_EARLY).toBe("Départ trop tôt");
  });
});

describe("OPEN_APP", () => {
  it("renvoie vers l'app un widget sans jeton", () => {
    expect(OPEN_APP).toBe("Ouvrir l'app");
  });
});

describe("REFUSAL_TEXTS", () => {
  it.each([
    ["departureMustFollowArrival", "Le départ doit suivre l'arrivée"],
    ["clearDepartureFirst", "Effacez d'abord le départ de ce jour"],
  ] as const)("dit le refus %s par « %s »", (refusal, text) => {
    expect(REFUSAL_TEXTS[refusal]).toBe(text);
  });
});

describe("HOLD_TO_PUNCH", () => {
  it("rappelle, après un appui interrompu, de maintenir le bouton", () => {
    expect(HOLD_TO_PUNCH).toBe("Maintiens le bouton pour pointer");
  });
});

describe("HOLD_HINT", () => {
  it("annonce à TalkBack que le bouton se maintient hors de lui", () => {
    expect(HOLD_HINT).toBe("Sans TalkBack, maintiens le bouton pour pointer");
  });
});

describe("punchMessage", () => {
  it.each([
    ["arrival", "Arrivée pointée à 08:30"],
    ["departure", "Départ pointé à 08:30"],
  ] as const)(
    "confirme un pointage de l'action %s : « %s »",
    (action, message) => {
      expect(punchMessage(action, "08:30")).toBe(message);
    },
  );
});

describe("editMessage", () => {
  it.each([
    ["arrivee", "08:30", "Arrivée corrigée à 08:30"],
    ["depart", "17:05", "Départ corrigé à 17:05"],
  ] as const)(
    "confirme une correction de %s à %s : « %s »",
    (field, time, message) => {
      expect(editMessage(field, time)).toBe(message);
    },
  );

  it.each([
    ["arrivee", "Arrivée effacée"],
    ["depart", "Départ effacé"],
  ] as const)("confirme un effacement de %s : « %s »", (field, message) => {
    expect(editMessage(field, null)).toBe(message);
  });
});

/** La journée du mercredi 18 novembre 2026, jour ouvré, aux heures données. */
function workday(arrivee: string | null, depart: string | null): PresenceDay {
  return { jour: "2026-11-18", arrivee, depart };
}

/** La journée du mercredi 11 novembre 2026, férié en semaine, aux heures données. */
function holiday(arrivee: string | null, depart: string | null): PresenceDay {
  return { jour: "2026-11-11", arrivee, depart };
}

describe("durationText", () => {
  it.each([
    ["un jour passé complet", undefined, "8 h 35", workday("08:30", "17:05")],
    ["aujourd'hui complet", "18:00", "8 h 35", workday("08:30", "17:05")],
    [
      "aujourd'hui arrivé à 08:15, sans départ",
      "11:27",
      "3 h 12",
      workday("08:15", null),
    ],
    [
      "aujourd'hui arrivé à 08:15, sans départ",
      "11:28",
      "3 h 13",
      workday("08:15", null),
    ],
    [
      "aujourd'hui arrivé à 08:15, parti à 16:45",
      "16:46",
      "8 h 30",
      workday("08:15", "16:45"),
    ],
    [
      "aujourd'hui, une arrivée à venir à 09:00",
      "08:40",
      "en cours",
      workday("09:00", null),
    ],
    [
      "aujourd'hui, une arrivée à 09:00",
      "09:00",
      "0 h 00",
      workday("09:00", null),
    ],
    ["un jour passé sans départ", undefined, "-", workday("08:30", null)],
    [
      "un jour passé qui n'a qu'un départ",
      undefined,
      "-",
      workday(null, "17:05"),
    ],
    ["aujourd'hui qui n'a qu'un départ", "18:00", "-", workday(null, "17:05")],
    ["un jour sans aucune heure", undefined, "", workday(null, null)],
    ["aujourd'hui sans aucune heure", "10:00", "", workday(null, null)],
    [
      "un férié en semaine sans aucune heure",
      undefined,
      "8 h 30",
      holiday(null, null),
    ],
    [
      "un férié en semaine pointé de 09:00 à 12:00",
      undefined,
      "3 h 00",
      holiday("09:00", "12:00"),
    ],
    [
      "un férié en semaine passé, à la seule arrivée",
      undefined,
      "-",
      holiday("09:00", null),
    ],
    [
      "aujourd'hui, un férié en semaine commencé à 09:00",
      "10:00",
      "1 h 00",
      holiday("09:00", null),
    ],
    [
      "aujourd'hui, un férié en semaine, une arrivée à venir à 09:00",
      "08:40",
      "en cours",
      holiday("09:00", null),
    ],
    [
      "un férié un dimanche sans aucune heure",
      undefined,
      "",
      emptyDay("2026-11-01"),
    ],
  ])(
    "affiche pour %s (heure courante : %s) « %s », à la journée de 510 minutes",
    (_, now, text, day) => {
      expect(durationText(day, 510, now)).toBe(text);
    },
  );

  it("affiche pour un férié en semaine sans aucune heure la journée réglée, « 7 h 00 » à 420 minutes", () => {
    expect(durationText(holiday(null, null), 420)).toBe("7 h 00");
  });
});

describe("pendingText", () => {
  it.each([
    [1, "En attente d'envoi (1)"],
    [3, "En attente d'envoi (3)"],
  ])("indique %i jour(s) en attente d'envoi par « %s »", (count, text) => {
    expect(pendingText(count)).toBe(text);
  });
});

describe("SAVED", () => {
  it("confirme le départ du dernier jour en attente par « Enregistré »", () => {
    expect(SAVED).toBe("Enregistré");
  });
});

describe("totalText", () => {
  it.each([
    [702, "11 h 42"],
    [0, "0 h 00"],
    [null, "- h --"],
  ])("écrit le total de la semaine %j « %s »", (minutes, text) => {
    expect(totalText(minutes)).toBe(text);
  });

  it.each([null, 0, 702, 2679, 5999])(
    `tient le total %j dans la case du total, taillée sur « ${TOTAL_SLOT_TEMPLATE} »`,
    (minutes) => {
      expect(totalText(minutes).length).toBeLessThanOrEqual(
        TOTAL_SLOT_TEMPLATE.length,
      );
    },
  );
});

describe("weekTargetText", () => {
  it.each([
    [510, "/ 42 h 30"],
    [420, "/ 35 h 00"],
  ])(
    "écrit après le total l'objectif de la semaine, cinq journées de %i minutes : « %s »",
    (workday, text) => {
      expect(weekTargetText(workday)).toBe(text);
    },
  );
});

describe("weekTargetSentence", () => {
  it.each([
    [510, "soit 42 h 30 par semaine"],
    [444, "soit 37 h 00 par semaine"],
  ])(
    "dit sous une journée de %i minutes l'objectif de la semaine qui en découle : « %s »",
    (workday, text) => {
      expect(weekTargetSentence(workday)).toBe(text);
    },
  );
});

describe("les textes de l'écran Réglages", () => {
  it.each([
    ["son titre, nom de l'engrenage qui l'ouvre", SETTINGS_TITLE, "Réglages"],
    ["le nom du réglage", WORKDAY_LABEL, "Durée d'une journée"],
    [
      "le refus d'un enregistrement",
      SETTING_NOT_SAVED,
      "Serveur injoignable, réglage non enregistré",
    ],
    ["le nom du chevron de retour sous TalkBack", BACK_LABEL, "Retour"],
  ])("écrit %s « %s »", (_, text, expected) => {
    expect(text).toBe(expected);
  });
});

describe("editHint", () => {
  it.each([
    ["arrivee", "Modifier l'arrivée du mercredi 18 novembre"],
    ["depart", "Modifier le départ du mercredi 18 novembre"],
  ] as const)("indique le geste qui corrige %s : « %s »", (field, hint) => {
    expect(editHint(field, "2026-11-18")).toBe(hint);
  });
});

/** Ce que TalkBack lit de la case d'heure `field`, sur une carte comme sur le widget. */
function timeSlot(field: TimeField): (shown: string) => string {
  return (shown) => timeSpoken(field, shown);
}

describe("la lecture sous TalkBack d'une valeur encore inconnue", () => {
  it.each([
    ["l'arrivée d'une carte", "-", "Arrivée non pointée", timeSlot("arrivee")],
    ["le départ d'une carte", "-", "Départ non pointé", timeSlot("depart")],
    ["la durée d'une carte", "-", "Durée incomplète", durationSpoken],
    [
      "la ligne du total",
      "- h --",
      "Total en chargement / 42 h 30",
      (shown: string) => totalSpoken(shown, 510),
    ],
    ["l'arrivée du widget", "-", "Arrivée non pointée", timeSlot("arrivee")],
    ["le départ du widget", "-", "Départ non pointé", timeSlot("depart")],
  ])("%s, qui affiche « %s », se lit « %s »", (_, shown, phrase, spoken) => {
    expect(spoken(shown)).toBe(phrase);
    expect(spoken(shown)).not.toContain(shown);
  });
});

describe("la lecture sous TalkBack d'une valeur connue", () => {
  it.each([
    [510, "Total 11 h 42 / 42 h 30"],
    [420, "Total 11 h 42 / 35 h 00"],
  ])(
    "lit toute la ligne d'un total connu, à la journée de %i minutes : « %s »",
    (workday, phrase) => {
      expect(totalSpoken("11 h 42", workday)).toBe(phrase);
    },
  );

  it("lit l'objectif de la journée réglée sur la ligne d'un total encore inconnu, « Total en chargement / 35 h 00 » à 420 minutes", () => {
    expect(totalSpoken("- h --", 420)).toBe("Total en chargement / 35 h 00");
  });

  it.each([
    ["arrivee", "08:30", "Arrivée 08:30"],
    ["depart", "17:05", "Départ 17:05"],
  ] as const)("lit l'heure %s pointée à %s « %s »", (field, shown, phrase) => {
    expect(timeSpoken(field, shown)).toBe(phrase);
  });

  it.each([
    ["une durée chiffrée", "8 h 35", durationSpoken],
    ["une durée en cours", "en cours", durationSpoken],
    ["la durée d'un jour sans aucune heure", "", durationSpoken],
  ])("laisse lire tel quel %s, « %s »", (_, shown, spoken) => {
    expect(spoken(shown)).toBeUndefined();
  });
});

describe("la lecture sous TalkBack d'une valeur qui se charge", () => {
  it.each([
    ["arrivee", "Arrivée en chargement"],
    ["depart", "Départ en chargement"],
  ] as const)(
    "lit la case d'heure %s d'une carte en squelette « %s »",
    (field, phrase) => {
      expect(loadingSpoken(TIME_LABELS[field])).toBe(phrase);
    },
  );

  it("lit la durée d'une carte en squelette « Durée en chargement »", () => {
    expect(loadingSpoken(DURATION_LABEL)).toBe("Durée en chargement");
  });
});

describe("weekOverline", () => {
  it.each([
    ["2026-11-23", "Semaine 48 · 2026"],
    ["2026-11-30", "Semaine 49 · 2026"],
    ["2025-12-29", "Semaine 1 · 2026"],
    ["2026-12-28", "Semaine 53 · 2026"],
  ])(
    "écrit au sur-titre de la semaine du %s son numéro et son année ISO : « %s »",
    (monday, overline) => {
      expect(weekOverline(monday)).toBe(overline);
    },
  );
});

describe("weekHeaderLabel", () => {
  it("fait lire à TalkBack la semaine en cours, sa plage et « cette semaine »", () => {
    expect(weekHeaderLabel("2026-11-23", true)).toBe(
      "Semaine 48 · 2026, 23 – 29 novembre, cette semaine",
    );
  });

  it("fait lire à TalkBack une autre semaine et sa plage seules", () => {
    expect(weekHeaderLabel("2026-11-30", false)).toBe(
      "Semaine 49 · 2026, 30 nov. – 6 déc.",
    );
  });
});
