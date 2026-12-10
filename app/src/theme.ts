/**
 * Le thème des écrans : la palette du mode du téléphone, prise dans `./palette`, et les polices du
 * prototype « Pouce », reprises telles quelles (issue #3, « Décisions », point 7).
 */

import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { SpaceGrotesk_500Medium } from "@expo-google-fonts/space-grotesk/500Medium";
import { SpaceGrotesk_700Bold } from "@expo-google-fonts/space-grotesk/700Bold";
import { useColorScheme } from "react-native";
import { PALETTES, type Palette } from "./palette";

/** Les couleurs d'un mode, de `./palette`, que les écrans prennent avec le reste du thème. */
export type { Palette };

/**
 * Rend la palette du mode du téléphone, clair ou sombre ; le thème suit le réglage du système.
 *
 * @returns La palette sombre si le téléphone est en mode sombre, la claire sinon.
 */
export function usePalette(): Palette {
  return PALETTES[useColorScheme() === "dark" ? "dark" : "light"];
}

/**
 * Les fichiers des polices, par nom de famille, à charger par `useFonts` avant tout rendu. Chaque
 * graisse est importée de son propre module : l'index d'un paquet `@expo-google-fonts` charge
 * toutes ses graisses.
 */
export const FONT_SOURCES = {
  Inter_400Regular,
  Inter_600SemiBold,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_700Bold,
};

/** Les familles à donner à `fontFamily` : Inter pour le texte, Space Grotesk pour les chiffres. */
export const FONTS = {
  text: "Inter_400Regular",
  textStrong: "Inter_600SemiBold",
  digits: "SpaceGrotesk_500Medium",
  digitsStrong: "SpaceGrotesk_700Bold",
} satisfies Record<string, keyof typeof FONT_SOURCES>;

/** La forme des boutons pleine largeur du prototype, `.primary` et `.secondary`. */
export const BUTTON = {
  height: 56,
  borderRadius: 16,
  alignItems: "center",
  justifyContent: "center",
} as const;

/** Le libellé de ces boutons ; sa couleur dépend du bouton et de son état. */
export const BUTTON_LABEL = { fontFamily: FONTS.textStrong, fontSize: 16 };

/**
 * Le petit texte des écrans : la ligne du total de la semaine, l'indicateur d'envoi et « Serveur
 * injoignable » ; sur l'écran Réglages, l'objectif qui suit le nom du réglage et le message de
 * refus. Une hauteur de ligne fixe : la ligne du total garde la sienne, l'indicateur d'envoi
 * affiché ou non, quelles que soient les métriques des deux polices.
 */
export const META_TEXT = {
  fontFamily: FONTS.text,
  fontSize: 13,
  lineHeight: 18,
};

/**
 * Le côté minimal d'une cible tactile, en dp, celui des consignes d'accessibilité d'Android
 * (`developer.android.com/guide/topics/ui/accessibility/apps`, « Use large, simple controls »,
 * lu le 2026-12-10).
 */
export const TOUCH_TARGET = 48;

/**
 * Un bouton fait d'une seule icône, l'engrenage de l'écran de la semaine ({@link ICON_GLYPH}) ou
 * le chevron de retour de l'écran Réglages : une cible tactile carrée, l'icône centrée ; sa couleur
 * se donne à part.
 */
export const ICON_BUTTON = {
  width: TOUCH_TARGET,
  height: TOUCH_TARGET,
  alignItems: "center",
  justifyContent: "center",
} as const;

/** Le glyphe d'un {@link ICON_BUTTON} tiré d'une police, l'engrenage ; sa couleur se donne à part. */
export const ICON_GLYPH = { fontSize: 22 };

/**
 * Le titre d'une heure, « ARRIVÉE » ou « DÉPART », puis l'heure, sur une carte de l'écran comme
 * sur le widget ; leur couleur se donne à part, selon le mode et l'heure.
 */
export const SLOT_LABEL = { fontFamily: FONTS.text, fontSize: 10 };
export const SLOT_TIME = { fontFamily: FONTS.digits, fontSize: 20 };

/**
 * Les chiffres tabulaires (fonctionnalité OpenType `tnum`, que portent les deux graisses de Space
 * Grotesk) : chaque chiffre prend la même largeur, `11:11` autant que `08:00`, et les heures
 * s'alignent d'une carte à l'autre (issue #47). À joindre à tout style de l'app en
 * `FONTS.digits` ou `FONTS.digitsStrong` ; pas au widget, dont la bibliothèque ne pose que la
 * police (`TextWidgetStyle` n'a pas de `fontVariant`) et qui n'aligne rien sur sa ligne unique.
 */
export const TABULAR_NUMS = { fontVariant: ["tabular-nums" as const] };
