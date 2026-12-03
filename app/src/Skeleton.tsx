/**
 * Le squelette d'une valeur de l'écran de la semaine qui se charge (issue #42, arrêt visuel du
 * 2026-12-03) : une barre arrondie à la place de la valeur, qui pulse doucement. Un gabarit
 * invisible, écrit dans le style de la valeur, tient sa place, comme la case du total de
 * `./WeekScreen` : la valeur, à son arrivée, la prend sans rien déplacer autour d'elle. La barre se
 * pose sur ce gabarit tel que le mesure `onTextLayout` (`./skeleton-bar`) : de la hauteur des
 * capitales de sa police, sur sa ligne de base, de toute sa largeur. TalkBack ne la lit pas : à
 * l'élément qui la contient de dire, s'il le faut, que la valeur se charge (`loadingSpoken` de
 * `./labels`).
 *
 * Tous les squelettes de l'écran pulsent d'une seule valeur animée, que {@link SkeletonPulse} anime
 * et leur passe ; hors de lui, un squelette reste fixe.
 */

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
} from "react";
import {
  Animated,
  type StyleProp,
  StyleSheet,
  Text,
  type TextStyle,
  useAnimatedValue,
  View,
} from "react-native";
import { type Bar, capBar } from "./skeleton-bar";
import type { Palette } from "./theme";
import { useReduceMotion } from "./use-reduce-motion";

/** Un aller-retour de la pulsation : de l'opacité pleine à {@link PULSE_MIN_OPACITY}, et retour. */
const PULSE_MS = 1000;
const PULSE_MIN_OPACITY = 0.5;

/**
 * La courbe d'un aller-retour : 0 au départ, 1 à mi-course, 0 à l'arrivée, en cosinus, sans à-coup
 * au demi-tour ni d'un tour au suivant. La valeur animée atteint donc `toValue` à mi-course et
 * revient d'où elle est partie. Le pilote natif rejoue cette courbe, échantillonnée image par image
 * (`__getNativeAnimationConfig` de `TimingAnimation.js`), depuis la valeur de départ à chaque tour,
 * et pose au bouclage la dernière image plutôt que `toValue` (`runAnimationStep` de
 * `FrameBasedAnimationDriver.kt`) ; react-native 0.88.1, lus le 2026-12-03.
 */
function thereAndBack(progress: number): number {
  return (1 - Math.cos(2 * Math.PI * progress)) / 2;
}

/** L'opacité que partagent les squelettes : pleine hors de {@link SkeletonPulse}. */
const PulseOpacity = createContext<Animated.Value | number>(1);

/**
 * Fait pulser tous les squelettes qu'il contient, d'une seule boucle pilotée nativement. Elle ne
 * tourne que si `active` est vrai, et jamais quand Android demande de supprimer les animations : les
 * squelettes restent alors fixes, à l'opacité pleine.
 *
 * @param active - Vrai tant que la pulsation doit tourner. L'écran de la semaine la lie au
 *   chargement de la semaine affichée : ses voisines, hors écran, portent des squelettes même quand
 *   elle est lue, et la feraient tourner sans fin.
 */
export function SkeletonPulse({
  active,
  children,
}: {
  active: boolean;
  children: ReactNode;
}) {
  const reduceMotion = useReduceMotion();
  const opacity = useAnimatedValue(1);
  useEffect(() => {
    // Une pulsation coupée en cours revient à l'opacité pleine.
    opacity.setValue(1);
    if (!active || reduceMotion) return;
    const pulsing = Animated.loop(
      Animated.timing(opacity, {
        toValue: PULSE_MIN_OPACITY,
        duration: PULSE_MS,
        easing: thereAndBack,
        useNativeDriver: true,
      }),
    );
    pulsing.start();
    return () => pulsing.stop();
  }, [active, reduceMotion, opacity]);
  return <PulseOpacity value={opacity}>{children}</PulseOpacity>;
}

/**
 * Le squelette d'une valeur : une barre de la couleur des filets (`line`), qui reste discrète sur
 * tous les fonds où un squelette se pose — une barre de `surface2` se confondrait avec la case
 * d'heure d'un jour ordinaire, de ce même fond. Le squelette prend la place de `template` écrit en
 * `textStyle`, selon les règles de mise en page de son parent ; la barre n'apparaît qu'une fois le
 * gabarit mesuré.
 *
 * @param template - Le texte gabarit de la valeur : « 00:00 » pour une heure.
 * @param textStyle - Le style de la valeur, que prend le gabarit.
 */
export function Skeleton({
  template,
  textStyle,
  palette,
}: {
  template: string;
  textStyle: StyleProp<TextStyle>;
  palette: Palette;
}) {
  const opacity = useContext(PulseOpacity);
  const [bar, setBar] = useState<Bar>();
  return (
    <View importantForAccessibility="no-hide-descendants">
      <Text
        style={[textStyle, styles.template]}
        onTextLayout={({ nativeEvent }) => {
          const [line] = nativeEvent.lines;
          if (line) setBar(capBar(line));
        }}
      >
        {template}
      </Text>
      {bar && (
        <Animated.View
          style={[styles.bar, bar, { backgroundColor: palette.line, opacity }]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { position: "absolute" },
  template: { opacity: 0 },
});
