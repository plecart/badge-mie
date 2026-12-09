/**
 * L'écran Réglages, ouvert par-dessus l'écran de la semaine (issue #69, « Décisions ») : la durée
 * d'une journée de travail, suivie de l'objectif de la semaine qui en découle. La toucher ouvre le
 * sélecteur d'heure natif, prérempli (`./workday-picker`) ; la valider l'enregistre aussitôt, sans
 * bouton. La valeur affichée prend tout de suite la durée choisie ; refusé, l'enregistrement la
 * ramène à celle d'avant et affiche un message, sans rien mettre en attente. « ← » ou le retour
 * d'Android ferment l'écran.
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
  ICON_GLYPH,
  META_TEXT,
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
  // Vrai après un enregistrement refusé, jusqu'au suivant réussi ou à la fermeture.
  const [refused, setRefused] = useState(false);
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

  function close() {
    setRefused(false);
    onClose();
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={close}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <SafeAreaProvider>
        <SafeAreaView style={[styles.screen, { backgroundColor: palette.bg }]}>
          <View style={styles.header}>
            <Pressable
              style={ICON_BUTTON}
              onPress={close}
              accessibilityRole="button"
              accessibilityLabel={BACK_LABEL}
            >
              <Text style={[ICON_GLYPH, { color: palette.fg }]}>←</Text>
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
              style={[styles.field, { backgroundColor: palette.surface2 }]}
              onPress={pick}
              disabled={saving !== null}
              accessibilityRole="button"
              accessibilityState={{ busy: saving !== null }}
            >
              <Text style={[styles.text, { color: palette.muted }]}>
                {WORKDAY_LABEL}
              </Text>
              <Text style={[styles.duration, { color: palette.fg }]}>
                {formatDuration(shown)}
              </Text>
            </Pressable>
            <Text style={[styles.text, { color: palette.muted }]}>
              {weekTargetSentence(shown)}
            </Text>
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
  // La case de la durée, comme une case d'heure d'une carte (`./DayCard`), qui ouvre le même
  // sélecteur.
  field: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  text: META_TEXT,
  duration: { fontFamily: FONTS.digitsStrong, fontSize: 28, ...TABULAR_NUMS },
});
