/**
 * Les textes de l'écran de la semaine qui dépendent d'un état : le libellé du bouton de pointage et
 * son indication pour TalkBack, le message de la barre du dernier geste, accepté, refusé ou
 * interrompu, la durée d'une carte, le sur-titre de l'en-tête et son libellé d'accessibilité, le
 * total de la semaine et son objectif, l'indicateur d'envoi (issue #4, décision 1 ; issue #33 ;
 * issue #42) ; ceux de l'écran Réglages (issue #69) ; ceux que le bouton du widget d'écran d'accueil
 * ajoute aux libellés de l'app (issue #20) ; et ce que TalkBack lit d'une valeur encore inconnue,
 * par son état plutôt que par le « - » affiché (issue #57), ou d'une valeur qui se charge, affichée
 * en squelette (issue #42). Un `…Text` rend ce qui s'affiche, un `…Spoken` ce qui se lit à sa
 * place, `undefined` quand TalkBack lit le texte affiché tel quel. Module pur : les écrans et le
 * widget les composent sans rien décider (PRD #1, module 5).
 */

import {
  dayLabel,
  dayMinutes,
  formatDuration,
  isoWeek,
  isoWeekYear,
  type PresenceDay,
  weekRangeLabel,
  weekTarget,
} from "@badge-mie/week";
import type { PunchAction, Refusal, TimeField } from "./punch";

/**
 * Ce qu'affiche une heure, une durée ou un total encore inconnus, que TalkBack lit par son état
 * ({@link timeSpoken}, {@link durationSpoken}, {@link totalSpoken}).
 */
export const MISSING = "-";

/** Le libellé des deux heures d'une journée, sur une carte de l'écran comme sur le widget. */
export const TIME_LABELS: Record<TimeField, string> = {
  arrivee: "Arrivée",
  depart: "Départ",
};

/** Ce que TalkBack lit d'une heure non pointée, à la place de son libellé et de « - ». */
const TIME_NOT_PUNCHED: Record<TimeField, string> = {
  arrivee: "Arrivée non pointée",
  depart: "Départ non pointé",
};

/**
 * Rend ce que TalkBack lit d'une case d'heure, sur une carte de l'écran comme sur le widget, tout
 * jour : son libellé et l'heure, ou qu'elle n'est pas pointée.
 *
 * @example timeSpoken("depart", "-") // « Départ non pointé »
 * @param field - L'heure de la case.
 * @param shown - Ce qu'affiche la case : l'heure `HH:MM`, ou {@link MISSING}.
 */
export function timeSpoken(field: TimeField, shown: string): string {
  return shown === MISSING
    ? TIME_NOT_PUNCHED[field]
    : `${TIME_LABELS[field]} ${shown}`;
}

/**
 * Rend ce que TalkBack lit d'une valeur d'une semaine qui se charge, que l'écran affiche en
 * squelette (`./Skeleton`, issue #42) : son nom, puis « en chargement ».
 *
 * @example loadingSpoken(TIME_LABELS.depart) // « Départ en chargement »
 * @param name - Le nom de la valeur, celui que l'écran affiche à côté d'elle.
 */
export function loadingSpoken(name: string): string {
  return `${name} en chargement`;
}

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
 * @param workday - La durée d'une journée de travail en minutes, le crédit d'un férié non pointé.
 * @param now - L'heure courante `HH:MM` pour la carte d'aujourd'hui, absente pour toute autre.
 * @returns Ce que compte le jour ({@link dayMinutes}), formaté : sa durée (« 8 h 35 ») s'il a ses
 *   deux heures, sa durée en direct aujourd'hui commencé et non terminé, de l'arrivée à `now`
 *   (« 0 h 00 » à l'heure d'arrivée), la journée `workday` (« 8 h 30 » pour 510) pour un férié du
 *   lundi au vendredi sans aucune heure ; sinon « en cours » aujourd'hui tant que `now` précède
 *   l'arrivée, et pour lui seul (issue #33, « Arrivée à venir »), un férié compris ; « - » pour
 *   tout autre jour qui a une heure sans l'autre ; rien pour un jour sans aucune heure.
 * @throws {RangeError} si `day.jour` n'est pas une date réelle, ou sur `now` ou une heure lue mal
 *   formés, comme {@link dayMinutes}.
 */
export function durationText(
  day: PresenceDay,
  workday: number,
  now?: string,
): string {
  const minutes = dayMinutes(day, workday, now);
  if (minutes !== null) return formatDuration(minutes);
  if (day.arrivee === null && day.depart === null) return "";
  return now !== undefined && day.depart === null ? "en cours" : MISSING;
}

/** Le nom de la durée d'une carte pour TalkBack, dans sa lecture incomplète comme en chargement. */
export const DURATION_LABEL = "Durée";

/**
 * Rend ce que TalkBack lit de la durée d'une carte à la place de ce qu'elle affiche.
 *
 * @param shown - Ce qu'affiche la carte, {@link durationText}.
 * @returns « Durée incomplète » pour {@link MISSING} ; `undefined` sinon — une durée, « en cours »
 *   ou rien —, que TalkBack lit telle qu'elle s'affiche.
 */
export function durationSpoken(shown: string): string | undefined {
  return shown === MISSING ? `${DURATION_LABEL} incomplète` : undefined;
}

/**
 * Rend le sur-titre de l'en-tête d'une semaine : son numéro et son année ISO, que le style du
 * sur-titre met en majuscules (issue #42).
 *
 * @example weekOverline("2026-11-23") // « Semaine 48 · 2026 »
 * @example weekOverline("2025-12-29") // « Semaine 1 · 2026 »
 * @param monday - Le lundi `AAAA-MM-JJ` de la semaine.
 * @throws {RangeError} si `monday` n'est pas une date réelle, comme {@link isoWeek}.
 */
export function weekOverline(monday: string): string {
  return `Semaine ${isoWeek(monday)} · ${isoWeekYear(monday)}`;
}

/**
 * Ce que TalkBack lit de la semaine en cours dans son en-tête, où l'écran ne la distingue que par la
 * couleur d'accent de sa ligne des dates (issue #42, journal de spec du 2026-12-03).
 */
const THIS_WEEK = "cette semaine";

/**
 * Rend le libellé d'accessibilité de l'en-tête d'une semaine, élément que TalkBack atteint et qui
 * porte les actions du changement de semaine (issue #42, décision « Actions d'accessibilité ») :
 * le sur-titre, la ligne des dates, puis « cette semaine » sur la seule semaine en cours, que
 * l'écran ne dit que par la couleur.
 *
 * @example weekHeaderLabel("2026-11-30", false) // « Semaine 49 · 2026, 30 nov. – 6 déc. »
 * @param monday - Le lundi `AAAA-MM-JJ` de la semaine.
 * @param isCurrent - Vrai pour la semaine en cours, dont le libellé se termine par « , cette
 *   semaine » : « Semaine 48 · 2026, 23 – 29 novembre, cette semaine ».
 * @throws {RangeError} si `monday` n'est pas une date réelle, ou pas un lundi, comme
 *   {@link weekRangeLabel}.
 */
export function weekHeaderLabel(monday: string, isCurrent: boolean): string {
  const label = `${weekOverline(monday)}, ${weekRangeLabel(monday)}`;
  return isCurrent ? `${label}, ${THIS_WEEK}` : label;
}

/**
 * Le total d'une semaine dont rien n'est lu : la forme de « 0 h 00 », un « - » par chiffre. Il
 * s'affiche quand elle est injoignable ; tant qu'elle se charge, la case du total porte à sa place
 * un squelette (`./Skeleton`, issue #42).
 */
const MISSING_TOTAL = `${MISSING} h ${MISSING}${MISSING}`;

/** Le mot devant le total de la semaine, sur la ligne du total comme dans sa lecture. */
export const TOTAL_LABEL = "Total";

/**
 * Le gabarit de la case du total : le plus large des totaux d'une semaine sous 100 h, chiffres à
 * chasse fixe. La case en prend la largeur et y cale le total à droite, pour que l'objectif
 * ({@link weekTargetText}) ne bouge pas d'une semaine à l'autre (arrêt visuel de #42,
 * 2026-12-03). Un total de 100 h ou plus, hors d'une semaine de travail, élargirait la case.
 */
export const TOTAL_SLOT_TEMPLATE = formatDuration(99 * 60);

/**
 * Rend le total de la semaine, sur la ligne du total devant son objectif ({@link weekTargetText}).
 *
 * @param minutes - Le total en minutes, `null` tant que rien n'est lu de la semaine.
 * @returns Le total formaté (« 11 h 42 »), {@link MISSING_TOTAL} (« - h -- ») s'il est inconnu.
 */
export function totalText(minutes: number | null): string {
  return minutes === null ? MISSING_TOTAL : formatDuration(minutes);
}

/**
 * Rend ce qui suit le total de la semaine : son objectif, cinq journées de travail (ADR-0001,
 * « Décision », point 5), affiché sur toute semaine, passée comprise, à la journée réglée du
 * moment (issue #69, « Décisions », « Une valeur unique, sans historique »).
 *
 * @example weekTargetText(510) // « / 42 h 30 »
 * @param workday - La durée d'une journée de travail en minutes.
 */
export function weekTargetText(workday: number): string {
  return `/ ${formatDuration(weekTarget(workday))}`;
}

/**
 * Rend ce que TalkBack lit de toute la ligne du total, un seul élément fait de trois textes — le
 * mot, la case du total et l'objectif —, dont le gabarit invisible de la case ne doit pas se lire.
 *
 * @param shown - Le total, {@link totalText} : {@link MISSING_TOTAL} tant que rien n'est lu de la
 *   semaine, que la case l'affiche — semaine injoignable — ou porte à sa place un squelette.
 * @param workday - La durée d'une journée de travail en minutes, d'où l'objectif
 *   ({@link weekTargetText}).
 * @returns À la journée de 510 minutes, « Total en chargement / 42 h 30 » pour
 *   {@link MISSING_TOTAL}, lu par son état plutôt que par ses tirets (issue #57) ;
 *   « Total 11 h 42 / 42 h 30 » sinon.
 */
export function totalSpoken(shown: string, workday: number): string {
  const target = weekTargetText(workday);
  return shown === MISSING_TOTAL
    ? `${loadingSpoken(TOTAL_LABEL)} ${target}`
    : `${TOTAL_LABEL} ${shown} ${target}`;
}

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
 * Rend l'indication, pour l'accessibilité, du geste qui corrige une heure d'un jour : le nom de
 * l'heure touchable est {@link timeSpoken}.
 *
 * @example editHint("arrivee", "2026-11-18") // « Modifier l'arrivée du mercredi 18 novembre »
 * @param field - L'heure à corriger.
 * @param date - La date `AAAA-MM-JJ` du jour.
 * @throws {RangeError} si `date` n'est pas une date réelle, comme {@link dayLabel}.
 */
export function editHint(field: TimeField, date: string): string {
  return `Modifier ${field === "arrivee" ? "l'arrivée" : "le départ"} du ${dayLabel(date)}`;
}

/** Le titre de l'écran Réglages, et le nom que TalkBack lit de l'engrenage qui l'ouvre. */
export const SETTINGS_TITLE = "Réglages";

/** Le nom que TalkBack lit du chevron de retour, qui ferme l'écran Réglages. */
export const BACK_LABEL = "Retour";

/** Le nom du réglage de la durée d'une journée de travail, au-dessus de sa valeur. */
export const WORKDAY_LABEL = "Durée d'une journée";

/**
 * Rend ce qui suit la durée d'une journée sur l'écran Réglages : l'objectif de la semaine qui en
 * découle, cinq journées, comme {@link weekTargetText}.
 *
 * @example weekTargetSentence(510) // « soit 42 h 30 par semaine »
 * @param workday - La durée d'une journée de travail en minutes.
 */
export function weekTargetSentence(workday: number): string {
  return `soit ${formatDuration(weekTarget(workday))} par semaine`;
}

/**
 * Le message d'un enregistrement du réglage refusé, sous sa valeur revenue à celle d'avant (issue
 * #69, « Décisions », « Sans réseau, l'enregistrement est refusé »).
 */
export const SETTING_NOT_SAVED = "Serveur injoignable, réglage non enregistré";
