/**
 * La carte d'un jour de l'écran de la semaine : son nom et son numéro, ses deux heures, et ce
 * qu'il compte — sa durée, ou le crédit d'un férié (`durationText`) — (issue #3, « Décisions »,
 * point 7). Une heure se touche pour la corriger quand le jour se corrige (issue #4, critères
 * « Écran »). Un jour non travaillé a sa carte grisée ; celle d'aujourd'hui reste mise en évidence
 * (ADR-0001, « Propositions UX »). Une durée qui atteint la journée de travail réglée s'écrit en
 * vert d'accent (issue #69), et celle d'aujourd'hui en cours avance en direct en sautillant
 * (issue #33). Sous TalkBack, une heure ou une durée qui affiche « - » se lit par son état (issue
 * #57). Tant que la semaine se charge, les deux heures et la durée laissent place à des squelettes
 * (`./Skeleton`), et chaque heure se lit « en chargement » (issue #42).
 */

import {
  formatDuration,
  isLive,
  type PresenceDay,
  reachesWorkday,
  type WeekDay,
} from "@badge-mie/week";
import { useEffect } from "react";
import {
  Animated,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  type TextStyle,
  useAnimatedValue,
  View,
} from "react-native";
import {
  DURATION_LABEL,
  durationSpoken,
  durationText,
  editHint,
  loadingSpoken,
  MISSING,
  TIME_LABELS,
  timeSpoken,
} from "./labels";
import type { TimeField } from "./punch";
import { Skeleton } from "./Skeleton";
import {
  FONTS,
  type Palette,
  SLOT_LABEL,
  SLOT_TIME,
  TABULAR_NUMS,
} from "./theme";
import { useReduceMotion } from "./use-reduce-motion";

/** Les deux heures d'une carte, dans l'ordre d'affichage. */
const TIME_FIELDS: readonly TimeField[] = ["arrivee", "depart"];

/** L'opacité des cases d'un jour futur. */
const FUTURE_OPACITY = 0.45;

/**
 * Le gabarit du squelette d'une heure : de chiffres tabulaires, elle a toujours la largeur de
 * « 00:00 ». Celui de la durée est une durée type, la journée de travail réglée
 * (`formatDuration(workday)`).
 */
const TIME_TEMPLATE = "00:00";

/**
 * Le sautillement de la durée en direct (issue #33, décision « Animation ») : le chiffre monte de
 * {@link HOP_HEIGHT} points puis redescend, en {@link HOP_MS}, toutes les {@link HOP_EVERY_MS}.
 */
const HOP_HEIGHT = 3;
const HOP_MS = 300;
const HOP_EVERY_MS = 4000;

/**
 * Le fond d'une carte : l'accent doux pour aujourd'hui, même non travaillé ; la surface atténuée
 * pour un autre jour non travaillé, passé ou à venir ; rien pour un autre jour à venir, dont les
 * cases s'estompent ; la surface pour un jour passé.
 */
function cardBackground(day: WeekDay, palette: Palette): string {
  if (day.isToday) return palette.accentSoft;
  if (day.isNonWorking) return palette.surface2;
  return day.isFuture ? "transparent" : palette.surface;
}

/**
 * @param name - Le jour abrégé, « Lun. » à « Dim. ».
 * @param presence - La journée lue, ou `undefined` tant que rien n'en est lu : semaine qui se
 *   charge, ou injoignable sans journées.
 * @param loading - Vrai tant que la semaine se charge (`isLoading` de `./week-store`) : les heures
 *   et la durée sont des squelettes.
 * @param now - L'heure courante `HH:MM` pour la carte d'aujourd'hui, `undefined` pour toute autre.
 * @param workday - La durée d'une journée de travail réglée, en minutes : le vert d'une journée
 *   atteinte, le crédit d'un férié non pointé, le gabarit du squelette de la durée.
 * @param onEdit - Ouvre la correction d'une heure ; `undefined` si le jour ne se corrige pas.
 */
export function DayCard({
  day,
  name,
  presence,
  loading,
  now,
  workday,
  onEdit,
  palette,
}: {
  day: WeekDay;
  name: string | undefined;
  presence: PresenceDay | undefined;
  loading: boolean;
  now: string | undefined;
  workday: number;
  onEdit: ((field: TimeField) => void) | undefined;
  palette: Palette;
}) {
  // Le vert d'accent pour une journée atteinte, la couleur du texte en dessous (issue #33).
  const durationStyle = [
    styles.duration,
    {
      color:
        presence && reachesWorkday(presence, workday, now)
          ? palette.accent
          : palette.fg,
    },
  ];
  const shownDuration = presence ? durationText(presence, workday, now) : "";
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: cardBackground(day, palette),
          borderColor: day.isToday ? palette.accent : palette.line,
        },
      ]}
    >
      <View style={styles.dayColumn}>
        <Text style={[styles.dayName, { color: palette.muted }]}>{name}</Text>
        <Text
          style={[
            styles.dayNumber,
            { color: day.isNonWorking ? palette.muted : palette.fg },
          ]}
        >
          {Number(day.date.slice(8))}
        </Text>
      </View>
      {TIME_FIELDS.map((field) => (
        <TimeSlot
          key={field}
          field={field}
          time={presence?.[field] ?? null}
          loading={loading}
          day={day}
          onEdit={onEdit && (() => onEdit(field))}
          palette={palette}
        />
      ))}
      {/* La colonne de la durée garde sa largeur, chargée ou non : les cases d'heure, qui prennent
          le reste, ne bougent pas. En chargement, elle se lit à la place de son squelette, muet. */}
      <View
        style={styles.durationColumn}
        accessible={loading}
        accessibilityLabel={loading ? loadingSpoken(DURATION_LABEL) : undefined}
      >
        {loading ? (
          <Skeleton
            template={formatDuration(workday)}
            textStyle={styles.duration}
            palette={palette}
          />
        ) : presence && now !== undefined && isLive(presence, now) ? (
          <LiveDuration style={durationStyle}>{shownDuration}</LiveDuration>
        ) : (
          <Text
            style={durationStyle}
            accessibilityLabel={durationSpoken(shownDuration)}
          >
            {shownDuration}
          </Text>
        )}
      </View>
    </View>
  );
}

/**
 * La durée en direct d'aujourd'hui, qui sautille toutes les {@link HOP_EVERY_MS} : elle avance à
 * chaque minute, et le dit. Le sautillement s'arrête au démontage — départ pointé, minuit passé —
 * et quand Android demande de supprimer les animations ; la durée avance alors sans bouger.
 */
function LiveDuration({
  style,
  children,
}: {
  style: StyleProp<TextStyle>;
  children: string;
}) {
  const reduceMotion = useReduceMotion();
  const offset = useAnimatedValue(0);
  useEffect(() => {
    // Un sautillement coupé en l'air retombe.
    offset.setValue(0);
    if (reduceMotion) return;
    const hop = { duration: HOP_MS / 2, useNativeDriver: true };
    const hopping = Animated.loop(
      Animated.sequence([
        Animated.timing(offset, {
          ...hop,
          toValue: -HOP_HEIGHT,
          delay: HOP_EVERY_MS - HOP_MS,
        }),
        Animated.timing(offset, { ...hop, toValue: 0 }),
      ]),
    );
    hopping.start();
    return () => hopping.stop();
  }, [reduceMotion, offset]);
  return (
    <Animated.Text style={[style, { transform: [{ translateY: offset }] }]}>
      {children}
    </Animated.Text>
  );
}

/**
 * Une case d'heure : son libellé, puis l'heure, ou « - » si elle manque, ou son squelette tant que
 * la semaine se charge ; TalkBack lit l'heure, qu'elle n'est pas pointée ({@link timeSpoken}), ou
 * qu'elle se charge ({@link loadingSpoken}). Touchable quand le jour se corrige : l'indication
 * d'accessibilité dit le geste.
 */
function TimeSlot({
  field,
  time,
  loading,
  day,
  onEdit,
  palette,
}: {
  field: TimeField;
  time: string | null;
  loading: boolean;
  day: WeekDay;
  onEdit: (() => void) | undefined;
  palette: Palette;
}) {
  const shown = time ?? MISSING;
  return (
    <Pressable
      style={[
        styles.slot,
        {
          // Sur une carte teintée, aujourd'hui ou grisée, les cases prennent la surface pour s'en
          // détacher.
          backgroundColor:
            day.isToday || day.isNonWorking
              ? palette.surface
              : palette.surface2,
          opacity: day.isFuture ? FUTURE_OPACITY : 1,
        },
      ]}
      onPress={onEdit}
      disabled={onEdit === undefined}
      accessibilityRole={onEdit && "button"}
      accessibilityLabel={
        loading ? loadingSpoken(TIME_LABELS[field]) : timeSpoken(field, shown)
      }
      accessibilityHint={onEdit && editHint(field, day.date)}
    >
      <Text style={[styles.slotLabel, { color: palette.muted }]}>
        {TIME_LABELS[field]}
      </Text>
      {loading ? (
        <Skeleton
          template={TIME_TEMPLATE}
          textStyle={styles.slotTime}
          palette={palette}
        />
      ) : (
        <Text
          style={[
            styles.slotTime,
            { color: time === null ? palette.muted : palette.fg },
          ]}
        >
          {shown}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 10,
    borderRadius: 16,
    borderWidth: 1,
  },
  dayColumn: { width: 44 },
  dayName: { fontFamily: FONTS.text, fontSize: 12 },
  dayNumber: { fontFamily: FONTS.digits, fontSize: 20, ...TABULAR_NUMS },
  // Le libellé et l'heure se calent à gauche à leur largeur, le squelette de l'heure à la sienne.
  slot: {
    flex: 1,
    height: 52,
    borderRadius: 12,
    paddingHorizontal: 10,
    justifyContent: "center",
    alignItems: "flex-start",
  },
  slotLabel: { ...SLOT_LABEL, textTransform: "uppercase" },
  slotTime: { ...SLOT_TIME, ...TABULAR_NUMS },
  durationColumn: { width: 64, alignItems: "flex-end" },
  duration: { textAlign: "right", fontFamily: FONTS.text, fontSize: 13 },
});
