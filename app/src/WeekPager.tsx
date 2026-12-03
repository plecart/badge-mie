/**
 * La page de l'écran de la semaine — en-tête, ligne du total et cartes —, qui suit le doigt d'un
 * glissement horizontal pour changer de semaine, le bas de l'écran restant hors de la zone (issue
 * #42, décisions « L'écran suit le doigt », « La semaine voisine entre vide, sans préchargement »,
 * « Réduire les animations » et « Zone et capture du geste »).
 *
 * La semaine affichée est rendue entre ses deux voisines, sur une bande de places d'une largeur
 * d'écran chacune, et les trois pages glissent d'une même translation ; la fin de course et le
 * retour en place sont animés par le pilote natif. Une page est clée par sa place : au lâcher, la
 * voisine entrée sous le doigt devient la semaine affichée telle qu'on la voyait ; un changement de
 * semaine sans glissement — action d'accessibilité, « Revenir à cette semaine », horloge — garde la
 * page affichée, et le focus de TalkBack sur son en-tête. Au changement de semaine par le
 * glissement, la place affichée avance dans le rendu même de la nouvelle semaine, et la translation
 * reste où la fin de course l'a menée : rien ne bouge à l'écran, quel que soit l'ordre dans lequel
 * Android applique ce rendu et une valeur animée, qu'il exécute après chaque lot de montage
 * (`didDispatchMountItems` de `NativeAnimatedModule.kt`, react-native 0.88.1, lu le 2026-12-03).
 * Les voisines sont cachées à TalkBack.
 *
 * Le geste se capte avant les cartes, en phase de capture, et seulement franchement horizontal
 * (`capturesSwipe`) : le toucher d'une heure et le défilement vertical restent aux cartes. Capté,
 * il ne se cède plus, et bloque le défilement natif des cartes jusqu'au lâcher : la zone, répondeur
 * JS, intercepte les touchers qui suivent (`onShouldBlockNativeResponder`, vrai par défaut, de
 * `PanResponder.js` ; `onInterceptTouchEvent` de `JSResponderHandler.kt` ; react-native 0.88.1,
 * lus le 2026-12-03), d'où `collapsable={false}`, qui garde à la zone sa vue native.
 */

import { addWeeks } from "@badge-mie/week";
import {
  type ReactNode,
  useEffectEvent,
  useLayoutEffect,
  useState,
} from "react";
import {
  Animated,
  Easing,
  PanResponder,
  StyleSheet,
  useAnimatedValue,
  useWindowDimensions,
  View,
} from "react-native";
import { useReduceMotion } from "./use-reduce-motion";
import { capturesSwipe, swipeStep, type WeekStep } from "./week-swipe";

/** La place des trois pages, en semaines depuis la semaine affichée, de gauche à droite. */
const SIDES = [-1, 0, 1];

/** La durée de la fin de course de la page, après un geste qui aboutit, ou de son retour. */
const SETTLE_MS = 250;

/**
 * @param monday - Le lundi `AAAA-MM-JJ` de la semaine affichée.
 * @param onStep - Change de semaine : `1` la suivante, `-1` la précédente. Le glissement l'appelle
 *   au lâcher d'un geste qui aboutit, la page au bout de sa course ; tout de suite, sans mouvement,
 *   quand Android demande de supprimer les animations.
 * @param renderPage - Rend la page d'une semaine par son lundi : la semaine affichée et ses deux
 *   voisines.
 */
export function WeekPager({
  monday,
  onStep,
  renderPage,
}: {
  monday: string;
  onStep: (step: WeekStep) => void;
  renderPage: (monday: string) => ReactNode;
}) {
  const reduceMotion = useReduceMotion();
  const { width } = useWindowDimensions();
  // La place de la semaine affichée sur la bande, le nombre de semaines parcourues par le
  // glissement : sa page se tient à `shift` largeurs du bord de la zone, et la translation au repos
  // les rattrape.
  const [shift, setShift] = useState(0);
  const rest = -shift * width;
  const offset = useAnimatedValue(0);

  // La fin de course a déjà mené la translation au repos ; seule une fenêtre qui change de largeur
  // l'en écarte.
  useLayoutEffect(() => offset.setValue(rest), [offset, rest]);

  // Lus au geste, sans recréer `PanResponder`, dont l'état du geste vit dans sa clôture : la
  // fonction de `useEffectEvent` appelle toujours son dernier rappel, hors d'un rendu
  // (`mountEvent` et `updateEvent` de `ReactFabric-dev.js`, react-native 0.88.1, lu le 2026-12-03).
  const follow = useEffectEvent((dx: number) => {
    if (!reduceMotion) offset.setValue(rest + dx);
  });
  const release = useEffectEvent((gesture: { dx: number; vx: number }) => {
    const step = swipeStep(gesture, width);
    if (reduceMotion) {
      if (step !== 0) onStep(step);
      return;
    }
    Animated.timing(offset, {
      toValue: rest - step * width,
      duration: SETTLE_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      // Interrompue par un nouveau geste, la fin de course laisse la semaine : la page suit ce
      // geste.
      if (!finished || step === 0) return;
      // Les deux mises à jour partent dans le même rendu : la première programme le rendu en
      // microtâche, la seconde le rejoint (`ensureRootIsScheduled` et
      // `scheduleImmediateRootScheduleTask` de `ReactFabric-prod.js`, react-native 0.88.1, lus le
      // 2026-12-03).
      setShift((count) => count + step);
      onStep(step);
    });
  });
  const [responder] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, gesture) =>
        capturesSwipe(gesture),
      onPanResponderMove: (_, gesture) => follow(gesture.dx),
      onPanResponderRelease: (_, gesture) => release(gesture),
      onPanResponderTerminationRequest: () => false,
      // Repris malgré tout par Android, le geste revient en place, comme un geste nul.
      onPanResponderTerminate: () => release({ dx: 0, vx: 0 }),
    }),
  );

  return (
    <View style={styles.zone} collapsable={false} {...responder.panHandlers}>
      {SIDES.map((side) => {
        const place = shift + side;
        return (
          <Animated.View
            key={place}
            style={[
              styles.page,
              { left: place * width, transform: [{ translateX: offset }] },
            ]}
            importantForAccessibility={
              side === 0 ? "auto" : "no-hide-descendants"
            }
          >
            {renderPage(addWeeks(monday, side))}
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  zone: { flex: 1 },
  page: { position: "absolute", top: 0, bottom: 0, width: "100%" },
});
