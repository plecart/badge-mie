/**
 * La semaine en cours, que l'écran de la semaine reconnaît pour y pointer et la marquer dans son
 * en-tête, et qu'il suit quand l'horloge passe à une nouvelle semaine (ADR-0001, « Contexte » :
 * « À l'ouverture, l'écran montre la semaine en cours ») ; une semaine passée ou à venir, où le
 * glissement l'a mené, reste affichée (issue #42).
 */

/**
 * Dit si le lundi affiché est celui de la semaine en cours, et non d'une semaine passée ou à venir.
 *
 * @param displayed - Le lundi `AAAA-MM-JJ` affiché.
 * @param current - Le lundi de la semaine en cours.
 */
export function isCurrentWeek(displayed: string, current: string): boolean {
  return displayed === current;
}

/**
 * Rend le lundi à afficher quand la semaine en cours change : un écran qui affichait l'ancienne
 * semaine en cours passe à la nouvelle, un écran sur une semaine passée ou à venir la garde.
 *
 * @param displayed - Le lundi `AAAA-MM-JJ` affiché.
 * @param previousCurrent - Le lundi de la semaine en cours d'avant le changement.
 * @param current - Le lundi de la semaine en cours d'à présent.
 * @returns `current` si `displayed` est `previousCurrent`, `displayed` sinon.
 */
export function followCurrentWeek(
  displayed: string,
  previousCurrent: string,
  current: string,
): string {
  return isCurrentWeek(displayed, previousCurrent) ? current : displayed;
}
