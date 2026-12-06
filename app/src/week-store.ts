/**
 * L'état local des semaines : les journées de chaque semaine, gardées sur le téléphone pour
 * s'afficher avant la réponse du serveur, ou à sa place sans réseau (PRD #1, « Interactions »,
 * « Lecture d'une semaine »). Une journée enregistrée par la File d'envoi (`./send-queue`) y entre
 * par {@link saveDay} ; la réponse du serveur y entre par {@link loadWeek}, sauf pour les jours en
 * attente d'envoi et les journées rangées pendant le chargement, qui l'emportent.
 *
 * Le stockage est injecté : dans l'application, l'espace local du jeton (`./local-space`), sur
 * `@react-native-async-storage/async-storage` ; un stockage en mémoire dans les tests.
 */

import {
  emptyDay,
  mondayOf,
  type PresenceDay,
  weekDates,
} from "@badge-mie/week";
import { parseWeek, ServerUnreachableError, TokenRejectedError } from "./api";

/** Un stockage clé-valeur de textes, de la forme d'`AsyncStorage`. */
export interface KeyValueStorage {
  /** Rend le texte rangé sous `key`, ou `null` s'il n'y en a pas. */
  getItem(key: string): Promise<string | null>;
  /** Range `value` sous `key`, en remplaçant le texte précédent. */
  setItem(key: string, value: string): Promise<void>;
}

/** Ce que l'écran affiche d'une semaine. */
export interface WeekView {
  /** Les journées de la semaine, ou `null` tant qu'aucune n'est connue. */
  days: PresenceDay[] | null;
  /**
   * Vrai quand le serveur est injoignable et qu'aucun état local ne le remplace ; la semaine que
   * {@link loadWeek} reconstruit depuis les jours en attente compte comme un état local.
   */
  unreachable: boolean;
}

/**
 * Dit si une semaine se charge : rien n'en est lu, et le serveur n'est pas dit injoignable. Une
 * semaine injoignable sans journées ne se charge plus : rien n'y arrivera avant le chargement
 * suivant.
 *
 * @example isLoading({ days: null, unreachable: true }) // false
 */
export function isLoading(view: WeekView): boolean {
  return view.days === null && !view.unreachable;
}

/** Le début de la clé de stockage de chaque semaine. */
export const WEEK_KEY_PREFIX = "semaine:";

/** La clé de stockage d'une semaine : une par lundi. */
function keyOf(monday: string): string {
  return `${WEEK_KEY_PREFIX}${monday}`;
}

/**
 * La dernière lecture-modification-écriture de l'état local, par stockage : la suivante l'attend.
 * Chaîne distincte de celle de la File d'envoi (`writesByStorage` de `./send-queue`) : l'une écrit
 * les semaines, l'autre la file.
 */
const writesByStorage = new WeakMap<KeyValueStorage, Promise<unknown>>();

/**
 * Exécute `task` à son tour : après la lecture-modification-écriture précédente de l'état local
 * de `storage`, et avant la suivante.
 *
 * @returns La promesse de `task`.
 */
function inTurn<T>(
  storage: KeyValueStorage,
  task: () => Promise<T>,
): Promise<T> {
  const done = (writesByStorage.get(storage) ?? Promise.resolve()).then(task);
  // Une écriture qui échoue ne bloque pas les suivantes.
  writesByStorage.set(
    storage,
    done.catch(() => undefined),
  );
  return done;
}

/**
 * Enregistre les journées d'une semaine dans l'état local, en remplaçant les précédentes.
 *
 * @param storage - Le stockage clé-valeur.
 * @param monday - Le lundi `AAAA-MM-JJ` de la semaine.
 * @param days - Les sept journées de la semaine, du lundi au dimanche.
 */
export async function saveWeek(
  storage: KeyValueStorage,
  monday: string,
  days: PresenceDay[],
): Promise<void> {
  await storage.setItem(keyOf(monday), JSON.stringify(days));
}

/**
 * Lit une semaine dans l'état local.
 *
 * @returns Les sept journées enregistrées — celles d'une semaine rangée à cinq journées par
 *   la version d'avant la PR #41, complétées du samedi et du dimanche vides —, ou `null` s'il
 *   n'y en a pas, si le texte rangé n'est pas du JSON, ou si ce JSON n'est pas la semaine de
 *   `monday` (voir {@link parseWeek}) : un état local illisible ou de forme inattendue compte
 *   comme absent.
 */
async function readLocalWeek(
  storage: KeyValueStorage,
  monday: string,
): Promise<PresenceDay[] | null> {
  const text = await storage.getItem(keyOf(monday));
  if (text === null) return null;
  let days: unknown;
  try {
    days = JSON.parse(text);
  } catch {
    return null;
  }
  return parseWeek(days, monday);
}

/**
 * Superpose des journées — jours en attente d'envoi, journées rangées dans l'état local — aux
 * journées d'une semaine : chaque journée dont une journée superposée porte la date est remplacée
 * par elle ; celles d'autres semaines n'y changent rien.
 */
function overlay(days: PresenceDay[], above: PresenceDay[]): PresenceDay[] {
  const byDate = new Map(above.map((day) => [day.jour, day]));
  return days.map((day) => byDate.get(day.jour) ?? day);
}

/** Les sept journées vides de la semaine de `monday`, du lundi au dimanche. */
function emptyWeek(monday: string): PresenceDay[] {
  return weekDates(monday).map(emptyDay);
}

/**
 * Les journées de `after` dont l'arrivée ou le départ diffère de la même journée de `before`, deux
 * lectures des sept journées d'une même semaine, du lundi au dimanche.
 */
function changedDays(
  before: PresenceDay[],
  after: PresenceDay[],
): PresenceDay[] {
  return after.filter(
    (day, index) =>
      day.arrivee !== before[index]?.arrivee ||
      day.depart !== before[index]?.depart,
  );
}

/**
 * Rend la semaine reconstruite à la place d'un état local manquant ou illisible : la semaine vide
 * que {@link saveDay} y aurait créée, si un jour en attente d'envoi est de cette semaine — il
 * prouve que ce téléphone y a pointé —, `null` sinon.
 *
 * @param pending - Les jours en attente d'envoi, de toutes les semaines.
 * @param monday - Le lundi `AAAA-MM-JJ` de la semaine.
 */
function rebuiltWeek(
  pending: PresenceDay[],
  monday: string,
): PresenceDay[] | null {
  return pending.some((day) => mondayOf(day.jour) === monday)
    ? emptyWeek(monday)
    : null;
}

/**
 * Range une journée dans l'état local de sa semaine, à la place de la précédente.
 *
 * Sa lecture-modification-écriture passe à son tour avec celles des autres `saveDay` et avec
 * l'écriture finale de {@link loadWeek} sur le même stockage : aucune ne s'intercale dans une
 * autre.
 *
 * @param storage - Le stockage clé-valeur.
 * @param day - La journée, de n'importe quel jour de la semaine.
 * @throws {RangeError} si `day.jour` n'est pas une date réelle.
 */
export async function saveDay(
  storage: KeyValueStorage,
  day: PresenceDay,
): Promise<void> {
  const monday = mondayOf(day.jour);
  await inTurn(storage, async () => {
    const days = (await readLocalWeek(storage, monday)) ?? emptyWeek(monday);
    await saveWeek(storage, monday, overlay(days, [day]));
  });
}

/**
 * Charge une semaine pour l'écran : l'état local d'abord, puis la réponse du serveur, l'un et
 * l'autre sous les jours en attente d'envoi.
 *
 * `show` est d'abord appelé avec l'état local, puis avec la réponse du serveur, enregistrée
 * ensuite dans l'état local telle qu'affichée. Un état local manquant, illisible ou qui ne se lit
 * pas laisse place à une semaine reconstruite, ses sept journées vides, si la file porte au début
 * du chargement au moins un jour de cette semaine, qui prouve que ce téléphone y a pointé ; sinon,
 * à `days: null`. La semaine reconstruite n'est jamais enregistrée. Si le serveur est injoignable
 * ({@link ServerUnreachableError}), le second appel reprend l'état local, laissé intact, avec
 * `unreachable` vrai s'il n'y en a pas. Toute autre panne — un état local qui ne se lit ni ne
 * s'écrit, une lecture qui échoue autrement — se dit comme un serveur injoignable : un dernier
 * appel garde les journées déjà affichées par ce chargement, avec `unreachable` vrai ; si l'état
 * local ne s'est pas lu, c'est le seul appel, et il porte la semaine reconstruite ou `null`.
 *
 * Chaque vue superpose les jours en attente de cette semaine à ses journées : un jour en attente
 * l'emporte sur la valeur du serveur comme sur celle de l'état local (PRD #1, story 38). Ce sont
 * les jours en attente au début du chargement, puis ceux du moment où la vue s'affiche, qui
 * l'emportent : un jour envoyé pendant la lecture peut manquer à la réponse du serveur. Une vue
 * sans journées (`days: null`) le reste, même si un jour de la semaine entre dans la file pendant
 * le chargement. Si la file ne se lit pas, la vue s'affiche sans superposition plutôt que pas du
 * tout.
 *
 * Une journée de l'état local qui a changé depuis sa lecture au début du chargement — un état
 * local manquant ou illisible comptant comme la semaine vide — y a été écrite entre-temps, par
 * {@link saveDay} notamment. Dans la vue de la réponse du serveur comme dans l'état local
 * enregistré, elle l'emporte sur cette réponse, qui peut précéder un pointage déjà envoyé, sorti
 * de la file, et sur les jours en attente au début du chargement, plus anciens qu'elle ; les jours
 * en attente au moment où la vue s'affiche l'emportent sur elle, la File d'envoi écrivant un jour
 * dans la file avant de le ranger dans l'état local. La relecture de l'état local, cette vue et
 * son enregistrement passent à leur tour avec les `saveDay` du même stockage : aucun ne
 * s'intercale entre eux. Une journée revenue à sa valeur du début avant la réponse du serveur — un
 * aller-retour de pointages, chacun déjà envoyé — ne se voit pas changée : la réponse, si elle
 * précède le dernier envoi, l'emporte jusqu'au chargement suivant.
 *
 * Chaque appel peut arriver après que l'écran est passé à une autre semaine : à l'appelant
 * d'ignorer une vue qui ne correspond plus à la semaine affichée.
 *
 * @param monday - Le lundi `AAAA-MM-JJ` de la semaine.
 * @param dependencies.storage - Le stockage de l'état local.
 * @param dependencies.read - La lecture de la semaine sur le serveur, jeton compris.
 * @param dependencies.pending - Les jours en attente d'envoi, de toutes les semaines.
 * @param show - Affiche une vue de la semaine.
 * @throws {TokenRejectedError} si le serveur refuse le jeton, seule erreur qui remonte ; l'état
 *   local n'est pas touché.
 */
export async function loadWeek(
  monday: string,
  {
    storage,
    read,
    pending,
  }: {
    storage: KeyValueStorage;
    read: (monday: string) => Promise<PresenceDay[]>;
    pending: () => Promise<PresenceDay[]>;
  },
  show: (view: WeekView) => void,
): Promise<void> {
  // Une file qui ne se lit pas ne cache pas la semaine : elle s'affiche sans superposition.
  const pendingNow = () => pending().catch((): PresenceDay[] => []);
  const atStart = await pendingNow();
  // Les jours en attente au début du chargement, puis ceux d'à présent, qui l'emportent : un jour
  // envoyé pendant la lecture peut manquer à la réponse du serveur.
  const withPending = async (days: PresenceDay[]): Promise<PresenceDay[]> =>
    overlay(overlay(days, atStart), await pendingNow());
  const rebuilt = rebuiltWeek(atStart, monday);
  // Les journées affichées en dernier par ce chargement.
  let shown: PresenceDay[] | null = null;
  try {
    const before = await readLocalWeek(storage, monday);
    const local = before ?? rebuilt;
    shown = local && (await withPending(local));
    show({ days: shown, unreachable: false });
    const fromServer = overlay(await read(monday), atStart);
    await inTurn(storage, async () => {
      const after = (await readLocalWeek(storage, monday)) ?? emptyWeek(monday);
      // Du dessous au-dessus : la réponse, les jours en attente au début, les journées rangées
      // pendant la lecture, la file d'à présent — raisons dans la doc de la fonction.
      const changed = changedDays(before ?? emptyWeek(monday), after);
      shown = overlay(overlay(fromServer, changed), await pendingNow());
      show({ days: shown, unreachable: false });
      await saveWeek(storage, monday, shown);
    });
  } catch (error) {
    if (error instanceof TokenRejectedError) throw error;
    const offline = error instanceof ServerUnreachableError;
    // Les journées déjà affichées portent déjà les jours en attente au début, à leur rang dans la
    // superposition : seule la file d'à présent s'y superpose encore. Un état local qui ne s'est
    // pas lu n'a rien affiché : la semaine reconstruite le remplace.
    const days = shown
      ? overlay(shown, await pendingNow())
      : rebuilt && (await withPending(rebuilt));
    show({ days, unreachable: !offline || days === null });
  }
}
