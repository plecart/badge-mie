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
 * page affichée, et le focus de TalkBack sur son en-tête ; venu pendant une fin de course, il
 * l'arrête et remet la page en place, et le geste ne change plus de semaine : sa cible se fige au
 * lâcher, et la dernière écriture gagne (`arrivalMonday`). Au changement de semaine par le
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
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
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
import {
  arrivalMonday,
  capturesSwipe,
  swipeStep,
  type WeekStep,
} from "./week-swipe";

/** La place des trois pages, en semaines depuis la semaine affichée, de gauche à droite. */
const SIDES = [-1, 0, 1];

/** La durée de la fin de course de la page, après un geste qui aboutit, ou de son retour. */
const SETTLE_MS = 250;

/**
 * @param monday - Le lundi `AAAA-MM-JJ` de la semaine affichée.
 * @param onChange - Change de semaine par la fonction qu'il reçoit, qui rend le lundi d'arrivée
 *   depuis le lundi affiché à l'instant où elle s'applique : la forme fonctionnelle d'un `setState`,
 *   à qui React passe l'état qu'ont laissé les mises à jour précédentes, dans leur ordre (« Updating
 *   state based on the previous state », `useState.md` de react.dev, lu le 2026-12-03). Le
 *   glissement l'appelle au lâcher d'un geste qui aboutit, la page au bout de sa course ; tout de
 *   suite, sans mouvement, quand Android demande de supprimer les animations.
 * @param renderPage - Rend la page d'une semaine par son lundi : la semaine affichée et ses deux
 *   voisines.
 */
export function WeekPager({
  monday,
  onChange,
  renderPage,
}: {
  monday: string;
  onChange: (arrival: (displayed: string) => string) => void;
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

  // Remet la page en place. La fin de course y a déjà mené la translation, mais une fenêtre qui
  // change de largeur l'en écarte, et un changement de semaine venu d'une autre voie pendant la fin
  // de course l'arrête où elle en est : `setValue` arrête l'animation en cours, dont le rappel reçoit
  // `finished: false`, une seule fois (`setValue` d'`AnimatedValue.js`, `stop` de
  // `TimingAnimation.js`, `__notifyAnimationEnd` d'`Animation.js`, react-native 0.88.1, lus le
  // 2026-12-03). La semaine que cette voie affiche apparaît alors en place d'un coup, comme tout
  // changement de semaine sans glissement.
  useLayoutEffect(() => offset.setValue(rest), [offset, rest, monday]);

  function follow(dx: number) {
    if (!reduceMotion) offset.setValue(rest + dx);
  }
  function release(gesture: { dx: number; vx: number }) {
    const step = swipeStep(gesture, width);
    // La semaine où mène le geste se fige au lâcher, sur `monday`, celle qu'on voit.
    const arrive = (to: WeekStep) =>
      onChange((displayed) => arrivalMonday(monday, to, displayed));
    if (reduceMotion) {
      if (step !== 0) arrive(step);
      return;
    }
    Animated.timing(offset, {
      toValue: rest - step * width,
      duration: SETTLE_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      // Interrompue — par un nouveau geste, que la page suit, ou par un changement de semaine venu
      // d'une autre voie —, la fin de course laisse la semaine.
      if (!finished || step === 0) return;
      // Les deux mises à jour partent dans le même rendu : la première programme le rendu en
      // microtâche, la seconde le rejoint (`ensureRootIsScheduled` et
      // `scheduleImmediateRootScheduleTask` de `ReactFabric-prod.js`, react-native 0.88.1, lus le
      // 2026-12-03). Si une autre voie a changé de semaine sans que l'écran l'ait encore rendue, la
      // semaine reste la sienne (`arrivalMonday`), et la page entrée la montre, en place.
      setShift((count) => count + step);
      arrive(step);
    });
  }

  // Le geste appelle `follow` et `release` du dernier rendu validé, sans recréer `PanResponder`,
  // dont l'état du geste vit dans sa clôture. React réserve `useEffectEvent` aux effets, et tient un
  // rappel lu hors d'un rendu par une référence écrite dans un effet, ici de mise en page, qui suit
  // chaque validation de façon synchrone (caveats de `useEffectEvent.md` ; « Write refs from
  // useEffect, read them in event handlers » de `useRef.md` ; « fires synchronously » de
  // `useLayoutEffect.md` ; react.dev, lus le 2026-12-03).
  const handlers = useRef({ follow, release });
  useLayoutEffect(() => {
    handlers.current = { follow, release };
  });
  const [responder] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, gesture) =>
        capturesSwipe(gesture),
      onPanResponderMove: (_, gesture) => handlers.current.follow(gesture.dx),
      onPanResponderRelease: (_, gesture) => handlers.current.release(gesture),
      onPanResponderTerminationRequest: () => false,
      // Repris malgré tout par Android, le geste revient en place, comme un geste nul.
      onPanResponderTerminate: () => handlers.current.release({ dx: 0, vx: 0 }),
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
