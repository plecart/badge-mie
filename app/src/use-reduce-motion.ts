/**
 * Le réglage d'accessibilité d'Android qui supprime les animations, suivi : les animations de
 * l'écran de la semaine — le sautillement de la durée en direct, le fondu de « Enregistré » — s'y
 * coupent (issue #33, critère « Réduire les animations »).
 *
 * React Native le tient pour actif quand l'échelle des animations de transition d'Android
 * (`Settings.Global.TRANSITION_ANIMATION_SCALE`) vaut 0, l'observe tant que l'application est au
 * premier plan, le relit à son retour, et émet `reduceMotionChanged` quand il change
 * (`AccessibilityInfoModule.kt` et `AccessibilityInfo.js`, react-native 0.88.1, lus le
 * 2026-11-30).
 */

import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/**
 * Rend vrai quand Android demande de supprimer les animations : lu au montage, puis suivi jusqu'au
 * démontage.
 *
 * @returns `false` tant que le réglage n'est pas lu, et s'il ne se lit pas.
 */
export function useReduceMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(
      setReduceMotion,
      // Sans le module natif, rien n'est lu : les animations restent permises.
      () => undefined,
    );
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduceMotion,
    );
    return () => subscription.remove();
  }, []);
  return reduceMotion;
}
