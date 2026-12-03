/**
 * Le glissement horizontal qui change de semaine sur l'écran de la semaine (issue #42, décisions
 * « Zone et capture du geste » et « Seuil et retour ») : quand la page capte un geste, ce qu'il fait
 * une fois lâché, et la semaine où il mène ; et les actions d'accessibilité de l'en-tête, qui en
 * tiennent lieu. Module pur : `./WeekPager` le branche sur `PanResponder`, l'en-tête de
 * `./WeekScreen` sur ses actions.
 *
 * Les distances sont en points indépendants de la densité et les vitesses en points par
 * milliseconde, les unités de `dx`, `dy` et `vx` dans l'état du geste de `PanResponder` : il les
 * tire des coordonnées et des horodatages du toucher, qu'Android donne en points et en
 * millisecondes (`_updateGestureStateOnMove` de `Libraries/Interaction/PanResponder.js` ;
 * `pxToDp` et `timestampMs` de `TouchesHelper.kt` ; react-native 0.88.1, lus le 2026-12-03).
 */

import { addWeeks } from "@badge-mie/week";

/** Le déplacement horizontal au-delà duquel la page capte un geste : en deçà, c'est un toucher. */
const CAPTURE_DISTANCE = 10;

/** Combien de fois plus horizontal que vertical un geste doit être pour que la page le capte. */
const HORIZONTAL_RATIO = 2;

/** La part de la largeur de l'écran au-delà de laquelle un geste lâché change de semaine. */
const COMMIT_FRACTION = 1 / 3;

/** La vitesse au-delà de laquelle un geste lâché, même court, change de semaine : un geste vif. */
const FLING_VELOCITY = 0.5;

/** Un changement de semaine : `1` la semaine suivante, `-1` la précédente. */
export type WeekStep = 1 | -1;

/**
 * Les actions d'accessibilité de l'en-tête, qui changent de semaine comme le glissement du même
 * sens, sans élément visible (issue #42, WCAG 2.5.1). Android ne remet à `onAccessibilityAction`
 * que les actions déclarées (`performAccessibilityAction` de `ReactAccessibilityDelegate.kt`,
 * react-native 0.88.1, lu le 2026-12-03).
 */
export const WEEK_ACTIONS = [
  { name: "previous", label: "Semaine précédente" },
  { name: "next", label: "Semaine suivante" },
];

/**
 * Rend le changement de semaine d'une action de {@link WEEK_ACTIONS}, par son nom.
 *
 * @param actionName - Le nom de l'action, `nativeEvent.actionName` d'`onAccessibilityAction`.
 */
export function weekActionStep(actionName: string): WeekStep {
  return actionName === "next" ? 1 : -1;
}

/**
 * Dit si la page capte un geste en cours : seulement s'il est franchement horizontal, pour laisser
 * aux cartes le défilement vertical et le toucher d'une heure.
 *
 * @param gesture - Le déplacement du doigt depuis le début du toucher, `dx` vers la droite et `dy`
 *   vers le bas.
 * @returns Vrai quand le doigt a parcouru plus de 10 points à l'horizontale, et plus du double de
 *   son déplacement vertical.
 */
export function capturesSwipe({ dx, dy }: { dx: number; dy: number }): boolean {
  return (
    Math.abs(dx) > CAPTURE_DISTANCE &&
    Math.abs(dx) > HORIZONTAL_RATIO * Math.abs(dy)
  );
}

/**
 * Rend ce que fait un geste capté au moment où le doigt se lève, dans le sens du doigt (convention
 * d'Android, issue #42) : vers la gauche, la semaine suivante ; vers la droite, la précédente ;
 * `0` pour le retour en place.
 *
 * Le geste aboutit s'il dépasse le tiers de la largeur, ou si sa dernière vitesse dépasse 0,5 point
 * par milliseconde dans le sens du déplacement ; sinon la page revient en place. Un geste lâché
 * au-delà du tiers aboutit donc quelle que soit sa vitesse.
 *
 * @param gesture - Le déplacement horizontal du doigt `dx` depuis la capture, et sa dernière
 *   vitesse `vx`, positifs vers la droite.
 * @param width - La largeur de l'écran.
 */
export function swipeStep(
  { dx, vx }: { dx: number; vx: number },
  width: number,
): WeekStep | 0 {
  const far = Math.abs(dx) > width * COMMIT_FRACTION;
  const fling =
    Math.sign(vx) === Math.sign(dx) && Math.abs(vx) > FLING_VELOCITY;
  if (!far && !fling) return 0;
  return dx < 0 ? 1 : -1;
}

/**
 * Rend le lundi où mène un geste qui aboutit, sa cible figée au lâcher : la semaine voisine de celle
 * qu'on voyait en lâchant, dans le sens du pas. Si une autre voie a changé de semaine depuis —
 * « Revenir à cette semaine », action d'accessibilité, horloge —, la semaine qu'elle affiche reste :
 * la dernière écriture gagne.
 *
 * @param released - Le lundi `AAAA-MM-JJ` affiché au lâcher.
 * @param step - Le changement de semaine du geste.
 * @param displayed - Le lundi affiché quand le changement s'applique.
 */
export function arrivalMonday(
  released: string,
  step: WeekStep,
  displayed: string,
): string {
  return displayed === released ? addWeeks(released, step) : displayed;
}
