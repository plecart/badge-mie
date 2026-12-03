/**
 * La bande du bas de l'écran de la semaine : la barre du dernier geste, puis le bouton du bas
 * (issue #4, décision 1 ; issue #47). Elle affiche ce qu'on lui passe, sans rien décider ; le
 * bouton du bas agit au toucher, ou, actif et à appui maintenu, par `./HoldButton`, grisé ou non.
 * Quand il passe du bouton de pointage à « Revenir à cette semaine », ou l'inverse, l'un se fond
 * dans l'autre (arrêt visuel de #42, 2026-12-03), sans mouvement quand Android demande de supprimer
 * les animations.
 */

import { useLayoutEffect, useState } from "react";
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  useAnimatedValue,
  View,
} from "react-native";
import { HoldButton } from "./HoldButton";
import { punchColors } from "./palette";
import { BUTTON, BUTTON_LABEL, FONTS, type Palette } from "./theme";
import { useReduceMotion } from "./use-reduce-motion";

/** La hauteur d'« Annuler », cible tactile, que la barre garde aussi pour un refus, sans lui. */
const TOUCH_HEIGHT = 48;

/**
 * La durée du fondu enchaîné du bouton du bas, choisi par le mainteneur à l'arrêt visuel de #42
 * plutôt qu'un effacement suivi d'une apparition. Mêlés, un bouton plein et un bouton clair
 * baissent le contraste de leurs libellés à mi-chemin (mesuré sur le widget, ADR-0002, « Le libellé
 * ne se mélange pas ») : la durée reste brève pour que ce creux ne se lise pas.
 */
const CROSSFADE_MS = 200;

/**
 * Le bouton du bas : `primary` pour le bouton de pointage, `secondary` pour « Revenir à cette
 * semaine », comme les boutons `.primary` et `.secondary` du prototype.
 */
export interface DockButton {
  label: string;
  /** L'action du bouton : au toucher, ou, à appui maintenu, à l'appui abouti. */
  onPress: () => void;
  variant: "primary" | "secondary";
  disabled?: boolean;
  /**
   * Grisé, sans être désactivé : le bouton de pointage d'un jour non travaillé prend un fond
   * neutre au lieu de l'accent, garde son libellé lisible et agit de même ; `disabled` décide seul
   * s'il agit.
   */
  muted?: boolean;
  /**
   * Présent, le bouton actif se maintient pour agir : `hint` l'annonce à TalkBack, sous lequel
   * l'activation agit directement, et `onInterrupted` part à un appui interrompu avant la fin.
   */
  hold?: { hint: string; onInterrupted: () => void };
}

/**
 * @param message - Le message de la barre du dernier geste, ou `null` quand la barre est cachée.
 * @param onUndo - Annule le dernier geste ; `undefined` laisse la barre sans « Annuler », pour un
 *   refus.
 * @param button - Le bouton du bas.
 */
export function PunchDock({
  message,
  onUndo,
  button,
  palette,
}: {
  message: string | null;
  onUndo: (() => void) | undefined;
  button: DockButton;
  palette: Palette;
}) {
  return (
    <View style={[styles.dock, { borderTopColor: palette.line }]}>
      {message !== null && (
        <View style={[styles.bar, { backgroundColor: palette.surface2 }]}>
          <Text
            style={[styles.message, { color: palette.fg }]}
            accessibilityLiveRegion="polite"
          >
            {message}
          </Text>
          {onUndo && (
            <Pressable
              style={styles.undoButton}
              onPress={onUndo}
              accessibilityRole="button"
            >
              <Text style={[styles.undo, { color: palette.accent }]}>
                Annuler
              </Text>
            </Pressable>
          )}
        </View>
      )}
      <FadingButton button={button} palette={palette} />
    </View>
  );
}

/**
 * Le bouton du bas, qui change de genre en fondu enchaîné : à un changement de `variant`, le
 * nouveau bouton paraît en {@link CROSSFADE_MS} sous l'ancien, qui s'efface en même temps, figé,
 * sans toucher et caché à TalkBack ; le nouveau agit dès le changement. Un changement dans le même
 * genre — « Pointer l'arrivée » puis « Pointer le départ » — s'affiche aussitôt ; un nouveau
 * changement de genre pendant le fondu le reprend depuis le bouton alors affiché.
 */
function FadingButton({
  button,
  palette,
}: {
  button: DockButton;
  palette: Palette;
}) {
  const reduceMotion = useReduceMotion();
  // 0 au début du fondu, 1 à sa fin : l'opacité du nouveau bouton, et celle de l'ancien à rebours.
  const progress = useAnimatedValue(1);
  // Le bouton du rendu précédent et celui qui s'efface, décidés dans le rendu même, sans effet,
  // comme le lundi affiché de `WeekScreen`.
  const [previous, setPrevious] = useState(button);
  const [leaving, setLeaving] = useState<DockButton | null>(null);
  if (button !== previous) {
    setPrevious(button);
    if (button.variant !== previous.variant && !reduceMotion) {
      setLeaving(previous);
    }
  }

  // Avant l'affichage : sans quoi le nouveau bouton paraîtrait plein, une image, avant son fondu.
  useLayoutEffect(() => {
    if (leaving === null) return;
    progress.setValue(0);
    const fade = Animated.timing(progress, {
      toValue: 1,
      duration: CROSSFADE_MS,
      useNativeDriver: true,
    });
    // Arrêté avant la fin — nouveau changement de genre, écran démonté —, le fondu ne retire rien.
    fade.start(({ finished }) => {
      if (finished) setLeaving(null);
    });
    return () => fade.stop();
  }, [leaving, progress]);

  return (
    <View>
      <Animated.View style={{ opacity: progress }}>
        <BottomButton {...button} palette={palette} />
      </Animated.View>
      {leaving && (
        <Animated.View
          style={[StyleSheet.absoluteFill, { opacity: fadeOut(progress) }]}
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
        >
          <BottomButton {...leaving} palette={palette} />
        </Animated.View>
      )}
    </View>
  );
}

/** L'opacité du bouton qui s'efface : celle du nouveau, à rebours. */
function fadeOut(progress: Animated.Value) {
  return progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
}

/**
 * Le fond et la couleur du libellé du bouton du bas : ceux de « Revenir à cette semaine », ou
 * ceux du bouton de pointage selon son état ({@link punchColors}).
 */
function buttonColors(
  { variant, disabled = false, muted = false }: DockButton,
  palette: Palette,
): [background: string, color: string] {
  if (variant === "secondary") return [palette.surface, palette.fg];
  const { background, color } = punchColors({ enabled: !disabled, muted });
  return [palette[background], palette[color]];
}

/**
 * Le bouton du bas, pleine largeur ; désactivé, il prend les couleurs éteintes et ne se maintient
 * pas ; grisé, il garde l'appui maintenu sur un fond neutre. Maintenu, son contour se dessine de
 * la couleur de son libellé.
 */
function BottomButton({
  palette,
  ...button
}: DockButton & { palette: Palette }) {
  const { label, onPress, variant, disabled = false, hold } = button;
  const secondary = variant === "secondary";
  const [background, color] = buttonColors(button, palette);
  const style = [
    BUTTON,
    { backgroundColor: background },
    secondary && [styles.secondary, { borderColor: palette.line }],
  ];
  const text = <Text style={[BUTTON_LABEL, { color }]}>{label}</Text>;
  if (hold && !disabled) {
    return (
      <HoldButton
        style={style}
        ringColor={color}
        hint={hold.hint}
        onDone={onPress}
        onInterrupted={hold.onInterrupted}
      >
        {text}
      </HoldButton>
    );
  }
  return (
    <Pressable
      style={style}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
    >
      {text}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dock: { borderTopWidth: 1, padding: 16, gap: 8 },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: TOUCH_HEIGHT,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  message: { flex: 1, fontFamily: FONTS.text, fontSize: 14 },
  undoButton: { minHeight: TOUCH_HEIGHT, justifyContent: "center" },
  undo: { fontFamily: FONTS.textStrong, fontSize: 14 },
  secondary: { borderWidth: 1 },
});
