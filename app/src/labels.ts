/**
 * Les textes de l'écran de la semaine qui dépendent d'un état : le libellé du bouton de pointage et
 * son indication pour TalkBack, le message de la barre du dernier geste, accepté, refusé ou
 * interrompu, la durée d'une carte, le total de la semaine et son objectif, l'indicateur d'envoi,
 * la ligne sous le bouton (issue #4, décision 1 ; issue #33) ; et ceux que le bouton du widget
 * d'écran d'accueil ajoute aux libellés de l'app (issue #20). Module pur : l'écran et le widget les
 * composent sans rien décider (PRD #1, module 5).
 */

import {
  dayLabel,
  dayMinutes,
  formatDuration,
  type PresenceDay,
  WEEK_TARGET_MINUTES,
} from "@badge-mie/week";
import type { PunchAction, Refusal, TimeField } from "./punch";

/** Ce qu'affiche une heure, une durée ou un total encore inconnus. */
export const MISSING = "-";

/** Le libellé des deux heures d'une journée, sur une carte de l'écran comme sur le widget. */
export const TIME_LABELS: Record<TimeField, string> = {
  arrivee: "Arrivée",
  depart: "Départ",
};

/** Le libellé du bouton de pointage pour chaque action (PRD #1, stories 12 à 15). */
export const PUNCH_LABELS: Record<PunchAction, string> = {
  arrival: "Pointer l'arrivée",
  departure: "Pointer le départ",
  done: "Journée terminée",
};

/**
 * Le libellé court du bouton du widget au repos, pour chaque action : « Badger » quand une heure
 * est à pointer, l'arrivée comme le départ (issue #20, décision du 2026-11-25). TalkBack lit
 * l'action entière, {@link PUNCH_LABELS}.
 */
export const WIDGET_PUNCH_LABELS: Record<PunchAction, string> = {
  arrival: "Badger",
  departure: "Badger",
  done: PUNCH_LABELS.done,
};

/**
 * Le libellé court du bouton du widget armé par un premier toucher, que le second confirme
 * (issue #20, « Double toucher », décision du 2026-11-25). TalkBack lit l'action entière,
 * {@link CONFIRM_LABELS}.
 */
export const WIDGET_CONFIRM = "Confirmer";

/** Le libellé, pour TalkBack, du bouton du widget armé : l'action que le second toucher pointe. */
export const CONFIRM_LABELS: Record<"arrival" | "departure", string> = {
  arrival: "Confirmer l'arrivée",
  departure: "Confirmer le départ",
};

/**
 * Le libellé du bouton du widget après un pointage refusé, dont le seul motif possible est un
 * départ qui ne suivrait pas l'arrivée (`punch` de `./punch`) : un toucher sans effet visible
 * passerait pour une panne (issues #14 et #20).
 */
export const DEPARTURE_TOO_EARLY = "Départ trop tôt";

/** Le libellé du bouton du widget sans jeton saisi : seule l'app saisit le jeton (issue #20). */
export const OPEN_APP = "Ouvrir l'app";

/**
 * Le message d'un appui sur le bouton de pointage interrompu avant la fin, affiché seul dans la
 * barre du dernier geste (ADR-0001, « Propositions UX ») : un toucher qui ne ferait rien
 * ressemblerait à une panne (issue #14, décisions du 2026-11-19).
 */
export const HOLD_TO_PUNCH = "Maintiens le bouton pour pointer";

/**
 * L'indication, pour TalkBack, du bouton de pointage : sous TalkBack, son activation pointe
 * directement ; sans lui, il se maintient.
 */
export const HOLD_HINT = "Sans TalkBack, maintiens le bouton pour pointer";

/** Le message d'un geste refusé, affiché seul dans la barre du dernier geste. */
export const REFUSAL_TEXTS: Record<Refusal, string> = {
  departureMustFollowArrival: "Le départ doit suivre l'arrivée",
  clearDepartureFirst: "Effacez d'abord le départ de ce jour",
};

/**
 * Rend le message d'un pointage accepté, affiché dans la barre « Annuler ».
 *
 * @example punchMessage("arrival", "08:42") // « Arrivée pointée à 08:42 »
 * @param action - L'action pointée.
 * @param time - L'heure `HH:MM` pointée.
 */
export function punchMessage(
  action: "arrival" | "departure",
  time: string,
): string {
  return `${action === "arrival" ? "Arrivée pointée" : "Départ pointé"} à ${time}`;
}

/**
 * Rend le message d'une correction ou d'un effacement accepté, de même forme qu'un pointage
 * (PRD #1, story 28 amendée).
 *
 * @example editMessage("depart", null) // « Départ effacé »
 * @param field - L'heure corrigée.
 * @param time - La nouvelle heure `HH:MM`, ou `null` pour un effacement.
 */
export function editMessage(field: TimeField, time: string | null): string {
  const arrival = field === "arrivee";
  if (time === null) return arrival ? "Arrivée effacée" : "Départ effacé";
  return `${arrival ? "Arrivée corrigée" : "Départ corrigé"} à ${time}`;
}

/**
 * Rend ce qu'affiche la carte d'un jour à la place de sa durée.
 *
 * @param day - La journée de la carte.
 * @param now - L'heure courante `HH:MM` pour la carte d'aujourd'hui, `null` pour toute autre.
 * @returns Ce que compte le jour ({@link dayMinutes}), formaté : sa durée (« 8 h 35 ») s'il a ses
 *   deux heures, sa durée en direct aujourd'hui commencé et non terminé, de l'arrivée à `now`
 *   (« 0 h 00 » à l'heure d'arrivée), « 8 h 30 » pour un férié du lundi au vendredi sans aucune
 *   heure ; sinon « en cours » aujourd'hui tant que `now` précède l'arrivée, et pour lui seul
 *   (issue #33, « Arrivée à venir »), un férié compris ; « - » pour tout autre jour qui a une
 *   heure sans l'autre ; rien pour un jour sans aucune heure.
 * @throws {RangeError} si `day.jour` n'est pas une date réelle, ou sur `now` ou une heure lue mal
 *   formés, comme {@link dayMinutes}.
 */
export function durationText(day: PresenceDay, now: string | null): string {
  const minutes = dayMinutes(day, now ?? undefined);
  if (minutes !== null) return formatDuration(minutes);
  if (day.arrivee === null && day.depart === null) return "";
  return now !== null && day.depart === null ? "en cours" : MISSING;
}

/**
 * Rend le total de la semaine, sur la ligne du total devant {@link WEEK_TARGET_TEXT}.
 *
 * @param minutes - Le total en minutes, `null` tant que la semaine se charge.
 * @returns Le total formaté (« 11 h 42 »), « - » s'il est inconnu.
 */
export function totalText(minutes: number | null): string {
  return minutes === null ? MISSING : formatDuration(minutes);
}

/**
 * Ce qui suit le total de la semaine : son objectif, « / 42 h 30 » (ADR-0001, « Décision »,
 * point 5), affiché sur toute semaine, passée comprise.
 */
export const WEEK_TARGET_TEXT = `/ ${formatDuration(WEEK_TARGET_MINUTES)}`;

/**
 * Rend le texte de l'indicateur d'envoi, à droite de la ligne du total, tant que des jours
 * attendent l'envoi (PRD #1, stories 39 et 40).
 *
 * @param count - Le nombre de jours en attente d'envoi, au moins un.
 * @returns « En attente d'envoi (n) ».
 */
export function pendingText(count: number): string {
  return `En attente d'envoi (${count})`;
}

/**
 * Le texte de l'indicateur d'envoi quand le dernier jour en attente vient de partir, affiché
 * quelques secondes (issue #33, décision « Enregistré »).
 */
export const SAVED = "Enregistré";

/**
 * Rend la ligne sous le bouton du bas : la date du jour et l'heure courante.
 *
 * @example clockLine("2026-11-18", "09:05") // « mercredi 18 novembre · 09:05 »
 * @param date - La date `AAAA-MM-JJ` du jour.
 * @param time - L'heure courante `HH:MM`.
 * @throws {RangeError} si `date` n'est pas une date réelle, comme {@link dayLabel}.
 */
export function clockLine(date: string, time: string): string {
  return `${dayLabel(date)} · ${time}`;
}

/**
 * Rend l'indication, pour l'accessibilité, du geste qui corrige une heure d'un jour : le nom de
 * l'heure touchable reste son texte visible.
 *
 * @example editHint("arrivee", "2026-11-18") // « Modifier l'arrivée du mercredi 18 novembre »
 * @param field - L'heure à corriger.
 * @param date - La date `AAAA-MM-JJ` du jour.
 * @throws {RangeError} si `date` n'est pas une date réelle, comme {@link dayLabel}.
 */
export function editHint(field: TimeField, date: string): string {
  return `Modifier ${field === "arrivee" ? "l'arrivée" : "le départ"} du ${dayLabel(date)}`;
}
