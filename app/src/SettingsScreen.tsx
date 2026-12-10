/**
 * L'écran Réglages, ouvert par-dessus l'écran de la semaine (issue #69, « Décisions ») : une ligne
 * par réglage, son nom et l'objectif de la semaine qui en découle à gauche, sa valeur à droite
 * (variante retenue à l'arrêt visuel de la PR #78). Toucher la ligne de la durée d'une journée ouvre
 * le sélecteur d'heure natif, prérempli (`./workday-picker`) ; le valider l'enregistre aussitôt,
 * sans bouton. La valeur affichée prend tout de suite la durée choisie ; refusé, l'enregistrement la
 * ramène à celle d'avant et affiche un message, sans rien mettre en attente. Le chevron de retour ou
 * le retour d'Android ferment l'écran.
 *
 * Un `Modal` de React Native, qui reçoit le retour d'Android par `onRequestClose` (react-native
 * 0.88, documentation de `Modal`, lue le 2026-12-09). Il dessine sous les barres du système comme
 * l'écran de la semaine : `statusBarTranslucent` et `navigationBarTranslucent`, que le bord à bord
 * de l'app impose de toute façon (`ReactModalHostView.kt`, react-native 0.88.1, lu le même jour).
 * Ses marges de zone sûre viennent d'un `SafeAreaProvider` à sa racine, comme le conseille la
 * documentation de `SafeAreaProvider` pour un modal (react-native-safe-area-context 5.11, lue le
 * même jour).
 */

import { formatDuration } from "@badge-mie/week";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import {
  BACK_LABEL,
  SETTING_NOT_SAVED,
  SETTINGS_TITLE,
  weekTargetSentence,
  WORKDAY_LABEL,
} from "./labels";
import {
  FONTS,
  ICON_BUTTON,
  META_TEXT,
  SLOT_TIME,
  TABULAR_NUMS,
  usePalette,
} from "./theme";
import { currentTime, instantAt, today } from "./today";
import { pickedWorkday, workdayTime } from "./workday-picker";

/**
 * @param visible - Vrai tant que l'écran est ouvert.
 * @param workday - La durée d'une journée réglée, en minutes, celle de l'écran de la semaine.
 * @param onSave - Enregistre une nouvelle durée, en minutes ; rejetée, l'écran affiche le refus.
 * @param onClose - Ferme l'écran.
 */
export function SettingsScreen({
  visible,
  workday,
  onSave,
  onClose,
}: {
  visible: boolean;
  workday: number;
  onSave: (minutes: number) => Promise<void>;
  onClose: () => void;
}) {
  const palette = usePalette();
  // La durée en cours d'enregistrement, affichée à la place de `workday` ; `null` sinon.
  const [saving, setSaving] = useState<number | null>(null);
  // Vrai après un enregistrement refusé, jusqu'au suivant réussi ou à la réouverture.
  const [refused, setRefused] = useState(false);
  // L'écran reste monté fermé : un refus arrivé après la fermeture ne se montre pas à la
  // réouverture. Réglé dans le rendu même, comme le lundi affiché de `./WeekScreen`.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setRefused(false);
  }
  const shown = saving ?? workday;

  async function save(minutes: number) {
    setSaving(minutes);
    try {
      await onSave(minutes);
      setRefused(false);
    } catch {
      setRefused(true);
    } finally {
      setSaving(null);
    }
  }

  /**
   * Ouvre le sélecteur d'heure natif sur la durée réglée. Fermé sans choix, il ne change rien, comme
   * la correction d'une heure (`edit` de `./use-gestures`).
   */
  function pick() {
    DateTimePickerAndroid.open({
      value: instantAt(today(), workdayTime(workday)),
      mode: "time",
      is24Hour: true,
      onValueChange: (_, selected) => {
        const minutes = pickedWorkday(currentTime(selected), workday);
        if (minutes !== null) void save(minutes);
      },
    });
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <SafeAreaProvider>
        <SafeAreaView style={[styles.screen, { backgroundColor: palette.bg }]}>
          <View style={styles.header}>
            <Pressable
              style={ICON_BUTTON}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={BACK_LABEL}
            >
              <View style={[styles.chevron, { borderColor: palette.fg }]} />
            </Pressable>
            <Text
              style={[styles.title, { color: palette.fg }]}
              accessibilityRole="header"
            >
              {SETTINGS_TITLE}
            </Text>
          </View>

          <View style={styles.content}>
            {/* Un seul élément pour TalkBack, qui lit le nom du réglage puis sa valeur. Pendant un
                enregistrement, il ne rouvre pas le sélecteur : deux enregistrements croisés
                pourraient conclure dans le désordre. */}
            <Pressable
              style={[styles.row, { backgroundColor: palette.surface2 }]}
              onPress={pick}
              disabled={saving !== null}
              accessibilityRole="button"
              accessibilityState={{ busy: saving !== null }}
            >
              <View style={styles.rowText}>
                <Text style={[styles.name, { color: palette.fg }]}>
                  {WORKDAY_LABEL}
                </Text>
                <Text style={[styles.text, { color: palette.muted }]}>
                  {weekTargetSentence(shown)}
                </Text>
              </View>
              <Text style={[styles.duration, { color: palette.fg }]}>
                {formatDuration(shown)}
              </Text>
            </Pressable>
            {refused && (
              <Text
                style={[styles.text, { color: palette.danger }]}
                accessibilityLiveRegion="polite"
              >
                {SETTING_NOT_SAVED}
              </Text>
            )}
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center" },
  title: { fontFamily: FONTS.textStrong, fontSize: 19 },
  content: { paddingHorizontal: 16, paddingTop: 16, gap: 8 },
  // Le chevron de retour, deux traits : le coin d'un carré tourné d'un huitième de tour, décalé
  // vers la droite pour que la pointe, et non le carré, se centre dans la cible tactile. Dessiné,
  // et non tiré d'une police, pour qu'il ne dépende ni de sa graisse ni de sa ligne de base.
  chevron: {
    width: 12,
    height: 12,
    marginLeft: 4,
    borderLeftWidth: 2.5,
    borderBottomWidth: 2.5,
    transform: [{ rotate: "45deg" }],
  },
  // La ligne de la durée, sur le fond d'une case d'heure d'une carte (`./DayCard`), qui ouvre le
  // même sélecteur.
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  rowText: { flex: 1 },
  name: { fontFamily: FONTS.text, fontSize: 15 },
  text: META_TEXT,
  duration: { ...SLOT_TIME, ...TABULAR_NUMS },
});
