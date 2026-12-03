/**
 * La barre d'un squelette (`./Skeleton`), calculée sur la ligne de son gabarit invisible telle que
 * la mesure `onTextLayout` de `Text` : de la hauteur des capitales de la police, posée sur la ligne
 * de base, là où s'écrivent les chiffres de la valeur, et de toute la largeur du gabarit (arrêt
 * visuel de #42, 2026-12-03). Module pur, sans React Native.
 */

/**
 * Les mesures d'une ligne de texte que rend `onTextLayout`, en points depuis le coin de la boîte du
 * texte. Sur Android, `ascender` est la distance du haut de la ligne à sa ligne de base, et
 * `capHeight` la hauteur d'un « T » dans la police et le corps du texte (`getFontMetrics` de
 * `FontMetricsUtil.kt`, `scratchPaintWithAttributes` de `TextLayoutManager.kt`,
 * `linesMeasurementsPayload` de `ParagraphEventEmitter.cpp` ; react-native 0.88.1, lus le
 * 2026-12-03).
 */
export interface TextLine {
  x: number;
  y: number;
  width: number;
  ascender: number;
  capHeight: number;
}

/** La place et la forme d'une barre, en points, dans la boîte du texte mesuré. */
export interface Bar {
  left: number;
  top: number;
  width: number;
  height: number;
  borderRadius: number;
}

/**
 * Rend la barre d'une ligne : de la largeur de la ligne, de la hauteur des capitales, son bas sur la
 * ligne de base, ses extrémités en demi-cercles.
 *
 * @example capBar({ x: 0, y: 0, width: 56.5, ascender: 20, capHeight: 14 })
 *   // { left: 0, top: 6, width: 56.5, height: 14, borderRadius: 7 }
 * @param line - La ligne du gabarit, mesurée par `onTextLayout`.
 */
export function capBar(line: TextLine): Bar {
  return {
    left: line.x,
    top: line.y + line.ascender - line.capHeight,
    width: line.width,
    height: line.capHeight,
    borderRadius: line.capHeight / 2,
  };
}
