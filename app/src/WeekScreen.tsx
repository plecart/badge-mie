/**
 * L'écran de la semaine, variante « Pouce » du prototype : la page de la semaine — l'en-tête, la
 * ligne du total sur l'objectif de la semaine et de l'indicateur d'envoi, les sept cartes du lundi
 * au dimanche — et la bande du bas (issue #3, « Décisions », point 7 ; issue #4, décision 1 ;
 * issue #33). Le total avance en direct avec la journée en cours. Il s'ouvre sur la semaine en
 * cours. Un glissement horizontal de la page change de semaine, sans borne : vers les semaines
 * passées, et vers les semaines à venir, dont aucun jour ne se pointe ni ne se corrige ; la page
 * suit le doigt, la bande du bas reste fixe (`./WeekPager`, issue #42). Pour qui ne glisse pas,
 * l'en-tête porte deux actions d'accessibilité qui font de même. L'écran passe à la nouvelle
 * semaine quand son horloge change de semaine, sauf s'il affiche une semaine passée ou à venir
 * (`./current-week`). On y pointe aujourd'hui en maintenant le bouton du bas, et on y corrige une
 * heure d'un jour passé ou d'aujourd'hui en la touchant (`./use-gestures`). Chaque geste passe par
 * la File d'envoi, que l'écran relance à son ouverture, au retour du réseau et au retour au premier
 * plan (issue #4, décision 8). Tant qu'une semaine se charge, ses valeurs laissent place à des
 * squelettes, qui pulsent ensemble tant que la semaine affichée se charge (`./Skeleton`, issue
 * #42). L'objectif de la semaine, le crédit d'un férié non pointé et le vert d'une journée atteinte
 * suivent la journée de travail réglée, la même pour toute semaine (issue #69) : celle du cache à
 * l'ouverture, puis celle du serveur, relue à l'ouverture, au retour au premier plan et à
 * l'ouverture de l'écran Réglages (`./settings-store`). Un engrenage en haut à droite, hors de la
 * page qui glisse, ouvre cet écran par-dessus (`./SettingsScreen`) ; la journée qui y est
 * enregistrée vaut aussitôt ici.
 */

import {
  addWeeks,
  dayMinutes,
  mondayOf,
  type PresenceDay,
  weekDays,
  weekRangeLabel,
  weekTotal,
} from "@badge-mie/week";
import { addNetworkStateListener } from "expo-network";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import {
  Animated,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useAnimatedValue,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  readSettings,
  readWeek,
  TokenRejectedError,
  writeDay,
  writeSettings,
} from "./api";
import { followCurrentWeek, isCurrentWeek } from "./current-week";
import { DayCard } from "./DayCard";
import {
  pendingText,
  SAVED,
  SETTINGS_TITLE,
  TOTAL_LABEL,
  TOTAL_SLOT_TEMPLATE,
  totalSpoken,
  totalText,
  weekHeaderLabel,
  weekOverline,
  weekTargetText,
} from "./labels";
import type { TimeField } from "./punch";
import { PunchDock } from "./PunchDock";
import { createSendQueue, justEmptied } from "./send-queue";
import { loadWorkday, saveWorkday } from "./settings-store";
import { SettingsScreen } from "./SettingsScreen";
import { Skeleton, SkeletonPulse } from "./Skeleton";
import {
  FONTS,
  ICON_BUTTON,
  ICON_GLYPH,
  META_TEXT,
  type Palette,
  TABULAR_NUMS,
  usePalette,
} from "./theme";
import { useClock } from "./use-clock";
import { useGestures } from "./use-gestures";
import { useReduceMotion } from "./use-reduce-motion";
import { refreshWidget } from "./widget-handler";
import {
  isLoading,
  type KeyValueStorage,
  loadWeek,
  type WeekView,
} from "./week-store";
import { WEEK_ACTIONS, weekActionStep, type WeekStep } from "./week-swipe";
import { WeekPager } from "./WeekPager";

/** Les jours abrégés des sept cartes, du lundi au dimanche. */
const DAY_NAMES = ["Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam.", "Dim."];

/**
 * Une semaine dont rien n'est encore lu : la semaine affichée tant qu'elle se charge, et ses deux
 * voisines, qui ne se lisent jamais avant d'être affichées (issue #42, décision « La semaine
 * voisine entre vide, sans préchargement »).
 */
const NOT_LOADED: WeekView = { days: null, unreachable: false };

/**
 * L'engrenage qui ouvre l'écran Réglages : « ⚙ » (U+2699) suivi du sélecteur de variante U+FE0E,
 * qui le demande en texte, de la couleur qu'on lui donne, plutôt qu'en emoji (décision du briefing
 * de la PR #78).
 */
const GEAR = "\u2699\uFE0E";

/** Le corps du sur-titre de l'en-tête, et son espacement de 0,08em. */
const OVERLINE_SIZE = 11;
const OVERLINE_SPACING = 0.08 * OVERLINE_SIZE;

/**
 * Combien de temps « Enregistré » reste affiché, puis la durée de son fondu (issue #33, décision
 * « Durées du toast »), retenues à l'arrêt visuel de la PR #54.
 */
const SAVED_VISIBLE_MS = 3000;
const SAVED_FADE_MS = 1000;

/**
 * @param token - Le jeton d'accès, pour lire et écrire les journées et le réglage sur le serveur.
 * @param storage - L'espace local du jeton (`./token-space`), où se rangent sa File d'envoi,
 *   l'état local de ses semaines et le cache de son réglage.
 * @param initialWorkday - La journée de travail réglée, en minutes, lue du cache de l'espace
 *   (`readCachedWorkday` de `./settings-store`) : l'objectif s'affiche dès l'ouverture à la
 *   dernière valeur connue, sans attendre le serveur, qui la remplace s'il en rend une autre.
 * @param onTokenRejected - Appelé quand le serveur refuse le jeton, à la lecture d'une semaine
 *   ou du réglage comme à l'envoi de la file ; il peut l'être plusieurs fois pour un même refus.
 */
export function WeekScreen({
  token,
  storage,
  initialWorkday,
  onTokenRejected,
}: {
  token: string;
  storage: KeyValueStorage;
  initialWorkday: number;
  onTokenRejected: () => void;
}) {
  const palette = usePalette();
  const clock = useClock();
  const currentMonday = mondayOf(clock.date);
  const [monday, setMonday] = useState(currentMonday);
  // La semaine en cours du rendu précédent. À son changement, le lundi affiché se règle par
  // `followCurrentWeek` dans le rendu même, sans effet : React applique un `setState` du composant
  // pendant son rendu par un nouveau rendu immédiat, avant tout affichage
  // (`enqueueRenderPhaseUpdate` et `renderWithHooksAgain` de `ReactFabric-prod.js`, react-native
  // 0.88.1, lu le 2026-11-19).
  const [previousCurrent, setPreviousCurrent] = useState(currentMonday);
  if (currentMonday !== previousCurrent) {
    setPreviousCurrent(currentMonday);
    setMonday((displayed) =>
      followCurrentWeek(displayed, previousCurrent, currentMonday),
    );
  }
  // Chaque vue garde le lundi qui l'a demandée : celle d'une autre semaine n'est pas affichée.
  const [loaded, setLoaded] = useState<{ monday: string; view: WeekView }>();
  // Incrémenté pour relire la semaine affichée : après un geste, au retour au premier plan.
  const [reloads, setReloads] = useState(0);
  const reload = () => setReloads((count) => count + 1);
  // Le nombre de jours en attente d'envoi, `null` tant que la file ne l'a pas dit.
  const [pending, setPending] = useState<number | null>(null);
  // La journée de travail réglée, en minutes, pour toute semaine affichée.
  const [workday, setWorkday] = useState(initialWorkday);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Incrémenté à chaque ouverture de l'écran Réglages, pour y relire la journée réglée.
  const [settingsOpenings, setSettingsOpenings] = useState(0);
  const reportTokenRejected = useEffectEvent(onTokenRejected);

  // Une file par jeton, dans son espace, qui envoie avec lui ; `reportTokenRejected` appelle
  // toujours le dernier `onTokenRejected` reçu.
  const queue = useMemo(
    () =>
      createSendQueue({
        storage,
        send: (day) => writeDay(token, day),
        // Chaque écriture de la file — pointage, correction, « Annuler », envoi réussi — se voit
        // aussi sur le widget.
        onChange: (count) => {
          setPending(count);
          void refreshWidget();
        },
        onTokenRejected: reportTokenRejected,
      }),
    [token, storage],
  );

  useEffect(() => {
    // Un chargement remplacé (autre semaine, ou la même redemandée) n'affiche plus rien.
    let current = true;
    loadWeek(
      monday,
      {
        storage,
        read: (week) => readWeek(token, week),
        pending: queue.pendingDays,
      },
      (view) => {
        if (current) setLoaded({ monday, view });
      },
    ).catch((error: unknown) => {
      // Seul un jeton refusé remonte de `loadWeek`.
      if (current && error instanceof TokenRejectedError) reportTokenRejected();
    });
    return () => {
      current = false;
    };
  }, [monday, token, storage, queue, reloads]);

  // La journée réglée, relue sur le serveur à l'ouverture de l'écran, au retour au premier plan et
  // à l'ouverture de l'écran Réglages ; sans réseau, celle déjà affichée reste.
  useEffect(() => {
    // Une lecture d'un autre jeton, ou d'un écran démonté, n'affiche plus rien.
    let current = true;
    const load = () =>
      loadWorkday({ storage, read: () => readSettings(token) }, (minutes) => {
        if (current) setWorkday(minutes);
      }).catch((error: unknown) => {
        // Seul un jeton refusé remonte de `loadWorkday`.
        if (current && error instanceof TokenRejectedError) {
          reportTokenRejected();
        }
      });
    void load();
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") void load();
    });
    return () => {
      current = false;
      appState.remove();
    };
  }, [token, storage, settingsOpenings]);

  // Les déclencheurs de la relance (issue #4, décision 8) : l'ouverture de l'écran, le retour du
  // réseau, le retour au premier plan, qui relit aussi la semaine affichée et le nombre de jours
  // en attente. `record` relance de lui-même.
  useEffect(() => {
    void queue.flush();
    queue.pendingDays().then(
      // Le compte lu ici ne remplace pas celui qu'une écriture de la file a pu dire avant lui.
      (days) => setPending((count) => count ?? days.length),
      // Une file qui ne se lit pas laisse l'indicateur caché.
      () => undefined,
    );
    const network = addNetworkStateListener(({ isConnected }) => {
      if (isConnected) void queue.flush();
    });
    const appState = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      reload();
      // Le widget a pu enregistrer un jour pendant l'absence de l'écran, par sa propre file : le
      // compte se relit avant la relance, dont les écritures le remplacent ensuite.
      void queue
        .pendingDays()
        .then(
          (days) => setPending(days.length),
          () => undefined,
        )
        .finally(() => queue.flush());
    });
    return () => {
      network.remove();
      appState.remove();
    };
  }, [queue]);

  // Tant qu'elle n'a rien affiché, la semaine se charge.
  const view = loaded?.monday === monday ? loaded.view : NOT_LOADED;
  const isCurrent = isCurrentWeek(monday, currentMonday);
  const gestures = useGestures({
    queue,
    view,
    monday,
    date: clock.date,
    onSaved: reload,
  });
  // Le changement de semaine des actions d'accessibilité de l'en-tête.
  const step = (weeks: WeekStep) =>
    setMonday((displayed) => addWeeks(displayed, weeks));

  function openSettings() {
    setSettingsOpen(true);
    setSettingsOpenings((count) => count + 1);
  }

  /**
   * Enregistre la journée choisie sur l'écran Réglages ; réussie, toute semaine affichée la prend
   * aussitôt. Un jeton refusé ferme l'écran Réglages et passe par `onTokenRejected`, appelé ici
   * directement : un gestionnaire d'événement n'appelle pas `reportTokenRejected`, réservé aux
   * effets (documentation de `useEffectEvent`, react.dev, lue le 2026-12-09).
   *
   * @throws l'erreur de l'écriture, hors jeton refusé : l'écran Réglages affiche le refus.
   */
  async function saveSettings(minutes: number) {
    try {
      await saveWorkday(
        { storage, write: (journee) => writeSettings(token, journee) },
        minutes,
      );
    } catch (error) {
      if (!(error instanceof TokenRejectedError)) throw error;
      setSettingsOpen(false);
      onTokenRejected();
      return;
    }
    setWorkday(minutes);
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.bg }]}>
      <View style={styles.pages}>
        <SkeletonPulse active={isLoading(view)}>
          <WeekPager
            monday={monday}
            onChange={setMonday}
            renderPage={(page) => (
              <WeekPage
                monday={page}
                view={page === monday ? view : NOT_LOADED}
                isCurrent={isCurrentWeek(page, currentMonday)}
                clock={clock}
                pending={pending}
                workday={workday}
                onEdit={gestures.edit}
                onStep={step}
                palette={palette}
              />
            )}
          />
        </SkeletonPulse>
        <Pressable
          style={styles.gear}
          onPress={openSettings}
          accessibilityRole="button"
          accessibilityLabel={SETTINGS_TITLE}
        >
          <Text style={[ICON_GLYPH, { color: palette.muted }]}>{GEAR}</Text>
        </Pressable>
      </View>

      <PunchDock
        message={gestures.message}
        onUndo={gestures.onUndo}
        button={
          isCurrent
            ? gestures.punchButton
            : {
                label: "Revenir à cette semaine",
                onPress: () => setMonday(currentMonday),
                variant: "secondary",
              }
        }
        palette={palette}
      />

      <SettingsScreen
        visible={settingsOpen}
        workday={workday}
        onSave={saveSettings}
        onClose={() => setSettingsOpen(false)}
      />
    </SafeAreaView>
  );
}

/**
 * La page d'une semaine : l'en-tête, la ligne du total et les sept cartes. La semaine affichée la
 * rend avec ce qui en est lu, ses deux voisines avec {@link NOT_LOADED}, pour le glissement.
 *
 * L'en-tête est un seul élément pour TalkBack : il lit la semaine (`weekHeaderLabel`) et propose
 * {@link WEEK_ACTIONS} (issue #42, décision « Actions d'accessibilité »).
 *
 * @param monday - Le lundi `AAAA-MM-JJ` de la semaine.
 * @param view - Ce qui est lu de la semaine.
 * @param isCurrent - Vrai pour la semaine en cours, dont la ligne des dates prend la couleur
 *   d'accent.
 * @param clock - La date du jour et l'heure courante.
 * @param pending - Le nombre de jours en attente d'envoi, `null` tant que la file ne l'a pas dit.
 * @param workday - La journée de travail réglée, en minutes : l'objectif, le crédit d'un férié non
 *   pointé, le vert d'une journée atteinte.
 * @param onEdit - Ouvre la correction d'une heure d'un jour lu.
 * @param onStep - Change de semaine : `1` la suivante, `-1` la précédente.
 */
function WeekPage({
  monday,
  view,
  isCurrent,
  clock,
  pending,
  workday,
  onEdit,
  onStep,
  palette,
}: {
  monday: string;
  view: WeekView;
  isCurrent: boolean;
  clock: ReturnType<typeof useClock>;
  pending: number | null;
  workday: number;
  onEdit: (day: PresenceDay, field: TimeField) => void;
  onStep: (step: WeekStep) => void;
  palette: Palette;
}) {
  const days = view.days;
  const loading = isLoading(view);
  // L'heure courante pour aujourd'hui, seul jour qui se compte en direct ; `undefined` pour un
  // autre, comme l'attend `dayMinutes`.
  const nowOn = (date: string) =>
    date === clock.date ? clock.time : undefined;
  // Ce que compte chaque jour, un férié en semaine non pointé compris, aujourd'hui en direct
  // (`dayMinutes`).
  const total =
    days &&
    weekTotal(days.map((day) => dayMinutes(day, workday, nowOn(day.jour))));
  const shownTotal = totalText(total);
  // Le style du total, que prennent aussi le gabarit de sa case et son squelette.
  const totalStyle = [styles.metaText, styles.totalValue];

  return (
    <>
      <View
        style={styles.header}
        accessible
        accessibilityLabel={weekHeaderLabel(monday, isCurrent)}
        accessibilityActions={WEEK_ACTIONS}
        onAccessibilityAction={({ nativeEvent }) =>
          onStep(weekActionStep(nativeEvent.actionName))
        }
      >
        <Text style={[styles.overline, { color: palette.muted }]}>
          {weekOverline(monday)}
        </Text>
        <Text
          style={[
            styles.range,
            { color: isCurrent ? palette.accent : palette.fg },
          ]}
        >
          {weekRangeLabel(monday)}
        </Text>
      </View>

      <View style={styles.meta}>
        <View style={styles.totalLine}>
          <View
            style={styles.total}
            accessible
            accessibilityLabel={totalSpoken(shownTotal, workday)}
          >
            <Text style={[styles.metaText, { color: palette.muted }]}>
              {TOTAL_LABEL}
            </Text>
            {/* La case du total : le gabarit invisible lui donne sa largeur, le total s'y cale à
                droite, et l'objectif qui la suit ne bouge plus d'une semaine à l'autre. Tant que
                la semaine se charge, un squelette du même gabarit tient sa place. */}
            {loading ? (
              <Skeleton
                template={TOTAL_SLOT_TEMPLATE}
                textStyle={totalStyle}
                palette={palette}
              />
            ) : (
              <View>
                <Text style={[totalStyle, styles.slotTemplate]}>
                  {TOTAL_SLOT_TEMPLATE}
                </Text>
                <Text
                  style={[totalStyle, styles.slotValue, { color: palette.fg }]}
                >
                  {shownTotal}
                </Text>
              </View>
            )}
            <Text style={[styles.metaText, { color: palette.muted }]}>
              {weekTargetText(workday)}
            </Text>
          </View>
          <SendIndicator count={pending} palette={palette} />
        </View>
        {view.unreachable && (
          <Text
            style={[styles.metaText, { color: palette.danger }]}
            accessibilityLiveRegion="polite"
          >
            Serveur injoignable
          </Text>
        )}
      </View>

      <ScrollView contentContainerStyle={styles.cards}>
        {weekDays(monday, clock.date).map((day, index) => {
          const presence = days?.[index];
          return (
            <DayCard
              key={day.date}
              day={day}
              name={DAY_NAMES[index]}
              presence={presence}
              loading={loading}
              now={nowOn(day.date)}
              workday={workday}
              // Jamais un jour futur, ni tant que la semaine n'est pas connue, même injoignable,
              // à la différence du pointage (`pressPunch`) : un jour passé a très probablement
              // des heures sur le serveur, et une heure posée sur une journée supposée vide
              // effacerait l'autre, le `PUT` portant la journée entière. La garde ne tient que
              // jusqu'au premier pointage de la semaine : il crée son état local (`saveDay`) — ou,
              // cet état perdu, la semaine reconstruite tant qu'il attend l'envoi (`loadWeek`) —,
              // et ses jours passés deviennent alors éditables comme vides.
              onEdit={
                presence && !day.isFuture
                  ? (field) => onEdit(presence, field)
                  : undefined
              }
              palette={palette}
            />
          );
        })}
      </ScrollView>
    </>
  );
}

/**
 * L'indicateur d'envoi, tout à droite de la ligne du total (PRD #1, stories 39 et 40 ;
 * issue #33) : un point orange et « En attente d'envoi (n) » tant que des jours attendent l'envoi ;
 * au départ du dernier, un point vert et « Enregistré », visible {@link SAVED_VISIBLE_MS} puis
 * effacé en {@link SAVED_FADE_MS} de fondu, sans fondu quand Android demande de supprimer les
 * animations ; rien sinon, à l'ouverture sur une file vide comprise.
 *
 * @param count - Le nombre de jours en attente d'envoi, `null` tant que la file ne l'a pas dit.
 */
function SendIndicator({
  count,
  palette,
}: {
  count: number | null;
  palette: Palette;
}) {
  const reduceMotion = useReduceMotion();
  // Lu au départ du fondu, sans en être une dépendance : basculer le réglage pendant « Enregistré »
  // ne relance pas son délai.
  const fadeDuration = useEffectEvent(() => (reduceMotion ? 0 : SAVED_FADE_MS));
  const opacity = useAnimatedValue(1);
  // Le compte du rendu précédent : « Enregistré » se décide à son changement, dans le rendu même,
  // sans effet, comme le lundi affiché au changement de la semaine en cours (`WeekScreen`).
  const [previous, setPrevious] = useState(count);
  const [saved, setSaved] = useState(false);
  if (count !== previous) {
    setPrevious(count);
    setSaved(justEmptied(previous, count));
  }

  useEffect(() => {
    if (!saved) return;
    opacity.setValue(1);
    const fade = Animated.timing(opacity, {
      toValue: 0,
      delay: SAVED_VISIBLE_MS,
      duration: fadeDuration(),
      useNativeDriver: true,
    });
    // Arrêté avant la fin — un jour remis en attente, l'écran démonté —, le fondu ne retire rien.
    fade.start(({ finished }) => {
      if (finished) setSaved(false);
    });
    return () => fade.stop();
  }, [saved, opacity]);

  if (count !== null && count > 0) {
    return (
      <Indicator
        dot={palette.pending}
        text={pendingText(count)}
        palette={palette}
      />
    );
  }
  if (!saved) return null;
  return (
    <Animated.View style={{ opacity }}>
      <Indicator dot={palette.accent} text={SAVED} palette={palette} />
    </Animated.View>
  );
}

/** Un point de couleur et son texte, l'état de l'indicateur d'envoi. */
function Indicator({
  dot,
  text,
  palette,
}: {
  dot: string;
  text: string;
  palette: Palette;
}) {
  return (
    <View style={styles.indicator}>
      <View style={[styles.dot, { backgroundColor: dot }]} />
      <Text style={[styles.metaText, { color: palette.muted }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pages: { flex: 1 },
  // En haut à droite, sur l'en-tête de la page sans le décaler ; la page glisse dessous.
  gear: { ...ICON_BUTTON, position: "absolute", top: 0, right: 4 },
  header: { alignItems: "center", paddingHorizontal: 16, paddingTop: 8 },
  overline: {
    fontFamily: FONTS.textStrong,
    fontSize: OVERLINE_SIZE,
    letterSpacing: OVERLINE_SPACING,
    textTransform: "uppercase",
  },
  range: { fontFamily: FONTS.digits, fontSize: 19, ...TABULAR_NUMS },
  meta: { paddingHorizontal: 16, paddingVertical: 12, gap: 4 },
  totalLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
  },
  indicator: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  metaText: META_TEXT,
  totalValue: { fontFamily: FONTS.digitsStrong, ...TABULAR_NUMS },
  // Les trois textes de la ligne du total, séparés de la largeur d'une espace.
  total: { flexDirection: "row", gap: 4 },
  slotTemplate: { opacity: 0 },
  slotValue: { position: "absolute", right: 0 },
  cards: { paddingHorizontal: 16, paddingBottom: 16, gap: 8 },
});
