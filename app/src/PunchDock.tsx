/**
 * La bande du bas de l'écran de la semaine : la barre du dernier geste, puis le bouton du bas
 * (issue #4, décision 1 ; issue #47). Elle affiche ce qu'on lui passe, sans rien décider ; le
 * bouton du bas agit au toucher, ou, actif et à appui maintenu, par `./HoldButton`, grisé ou non.
 * Quand il passe du bouton de pointage à « Revenir à cette semaine », ou l'inverse, l'ancien
 * s'efface puis le nouveau paraît (arrêt visuel de #42, 2026-12-03), sans mouvement quand Android
 * demande de supprimer les animations.
 */

import { useEffect, useState } from "react";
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
 * La durée de chaque temps du fondu du bouton du bas : l'ancien s'efface, puis le nouveau paraît.
 * Jamais les deux à la fois : mêlés, un bouton plein et un bouton clair perdent le contraste de
 * leur libellé à mi-chemin (ADR-0002, « Le libellé ne se mélange pas »).
 */
const FADE_STEP_MS = 100;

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
 * Le bouton du bas, qui change de genre en deux temps : à un changement de `variant`, l'ancien
 * bouton, figé et sans toucher, s'efface en {@link FADE_STEP_MS}, puis le nouveau paraît en autant.
 * Un changement dans le même genre — « Pointer l'arrivée » puis « Pointer le départ » — s'affiche
 * aussitôt ; un retour au genre affiché pendant l'effacement l'interrompt et le fait reparaître.
 */
function FadingButton({
  button,
  palette,
}: {
  button: DockButton;
  palette: Palette;
}) {
  const reduceMotion = useReduceMotion();
  const opacity = useAnimatedValue(1);
  // Le dernier bouton affiché, que l'effacement montre jusqu'au bout. Il suit le bouton reçu dans
  // le rendu même tant que le genre ne change pas, comme le lundi affiché de `WeekScreen`.
  const [shown, setShown] = useState(button);
  const target = button.variant;
  const changing = target !== shown.variant;
  if (!changing && button !== shown) setShown(button);

  useEffect(() => {
    if (!changing) {
      Animated.timing(opacity, {
        toValue: 1,
        duration: reduceMotion ? 0 : FADE_STEP_MS,
        useNativeDriver: true,
      }).start();
      return;
    }
    // Passer au genre visé suffit : le rendu qui suit y trouve le bouton reçu et l'affiche.
    const reveal = () => setShown((last) => ({ ...last, variant: target }));
    if (reduceMotion) {
      reveal();
      return;
    }
    const fade = Animated.timing(opacity, {
      toValue: 0,
      duration: FADE_STEP_MS,
      useNativeDriver: true,
    });
    // Interrompu — retour au genre affiché, écran démonté —, l'effacement ne change rien.
    fade.start(({ finished }) => {
      if (finished) reveal();
    });
    return () => fade.stop();
  }, [changing, target, reduceMotion, opacity]);

  return (
    <Animated.View
      style={{ opacity }}
      pointerEvents={changing ? "none" : "auto"}
    >
      <BottomButton {...(changing ? shown : button)} palette={palette} />
    </Animated.View>
  );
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
