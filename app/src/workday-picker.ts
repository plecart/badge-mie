/**
 * La durée d'une journée de travail dans le sélecteur d'heure natif d'Android, en 24 h, qui la
 * règle à la minute (issue #69, « Décisions », « Saisie ») : la durée s'y lit comme une heure
 * `HH:MM`, 510 minutes à « 08:30 ». Module pur : l'écran Réglages ouvre le sélecteur, et lit l'heure
 * choisie par `currentTime` de `./today`, comme la correction d'une heure (`./use-gestures`).
 */

import { isWorkdayMinutes } from "@badge-mie/week";

const HOUR_MINUTES = 60;

/** Écrit un nombre sur deux chiffres, complété d'un zéro à gauche. */
function twoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * Rend l'heure qui préremplit le sélecteur pour une durée de journée.
 *
 * @example workdayTime(510) // « 08:30 »
 * @param workday - La durée en minutes, de 1 à 1439 : 1440, que le sélecteur n'atteint pas, n'a
 *   pas d'heure.
 * @returns L'heure `HH:MM` de `00:01` à `23:59`.
 */
export function workdayTime(workday: number): string {
  return `${twoDigits(Math.floor(workday / HOUR_MINUTES))}:${twoDigits(workday % HOUR_MINUTES)}`;
}

/**
 * Rend la durée de journée choisie au sélecteur, ou `null` quand le choix ne change rien : la
 * durée déjà réglée, ou « 00:00 », une journée nulle hors de {@link isWorkdayMinutes}, que le
 * choix traite comme « Annuler ».
 *
 * @example pickedWorkday("07:24", 510) // 444
 * @param time - L'heure choisie, `HH:MM` de `00:00` à `23:59`, telle que la rend `currentTime`.
 * @param current - La durée déjà réglée, en minutes.
 * @returns La nouvelle durée en minutes, de 1 à 1439, ou `null`.
 */
export function pickedWorkday(time: string, current: number): number | null {
  const minutes =
    Number(time.slice(0, 2)) * HOUR_MINUTES + Number(time.slice(3, 5));
  return isWorkdayMinutes(minutes) && minutes !== current ? minutes : null;
}
