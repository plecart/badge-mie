/**
 * L'espace local d'un jeton (issue #68) : la File d'envoi (`./send-queue`), l'état local des
 * semaines (`./week-store`) et le cache du réglage (`./settings-store`, issue #69) d'un jeton
 * sont rangés sous un préfixe tiré de l'empreinte de ce jeton, jamais du jeton en clair. Un autre
 * jeton ouvre un autre espace, vide au départ ; un jeton tourné laisse le sien intact, pointages
 * en attente compris, qui ne partent plus (issue #68, « Décisions », option A).
 *
 * L'empreinte est injectée : SHA-256 en hexadécimal, par `expo-crypto` dans l'application
 * (`./token-space`, seul à ouvrir les espaces de l'app et du widget), par Node dans les tests. Les
 * clés que l'espace ne porte pas — la phase du widget (`PHASE_KEY` de `./widget-task`) — restent
 * sur le stockage de l'appareil.
 */

import { mergeQueues, QUEUE_KEY } from "./send-queue";
import { type KeyValueStorage, WEEK_KEY_PREFIX } from "./week-store";

/**
 * Le stockage de l'appareil, de la forme d'`AsyncStorage` : en plus de lire et d'écrire, il liste
 * et retire ses clés, ce que demande la reprise des anciennes clés.
 */
export interface DeviceStorage extends KeyValueStorage {
  /** Rend toutes les clés rangées. */
  getAllKeys(): Promise<readonly string[]>;
  /** Retire le texte rangé sous `key` ; sans effet s'il n'y en a pas. */
  removeItem(key: string): Promise<void>;
}

/** Un jeton, et son espace local ({@link openSpace}). */
export interface Session {
  token: string;
  storage: KeyValueStorage;
}

/** La fusion d'une ancienne clé dans l'espace : son texte, puis celui de l'espace ou `null`. */
type Merge = (legacy: string, current: string | null) => string;

/**
 * Les espaces ouverts, par stockage de l'appareil puis par préfixe : un même jeton rend toujours
 * le même objet. La File d'envoi et l'état local des semaines sérialisent leurs écritures par
 * objet de stockage (`writesByStorage` de `./send-queue` et de `./week-store`) : l'app et son
 * widget, qui ouvrent chacun l'espace du jeton du coffre, partagent ainsi leurs chaînes.
 */
const spaces = new WeakMap<DeviceStorage, Map<string, KeyValueStorage>>();

/**
 * La reprise des anciennes clés, par stockage de l'appareil : une seule à la fois, partagée par
 * toutes les ouvertures, et oubliée si elle échoue, pour être retentée à l'ouverture suivante.
 */
const adoptions = new WeakMap<DeviceStorage, Promise<void>>();

/** Rend l'espace de `prefix` sur `device`, le même objet à chaque appel. */
function spaceOf(device: DeviceStorage, prefix: string): KeyValueStorage {
  const opened = spaces.get(device) ?? new Map<string, KeyValueStorage>();
  spaces.set(device, opened);
  const space = opened.get(prefix) ?? {
    getItem: (key) => device.getItem(prefix + key),
    setItem: (key, value) => device.setItem(prefix + key, value),
  };
  opened.set(prefix, space);
  return space;
}

/** La fusion qui garde le texte de l'espace, s'il en a un. */
const keepCurrent: Merge = (legacy, current) => current ?? legacy;

/**
 * La fusion d'une ancienne clé, ou `undefined` pour une clé qui n'est pas à reprendre : ce que
 * l'espace tient déjà — après une reprise interrompue, ce qu'elle y a copié — l'emporte sur
 * l'ancienne clé, entrée par entrée pour la File d'envoi ({@link mergeQueues}), en entier pour
 * une semaine.
 */
function mergeOf(key: string): Merge | undefined {
  if (key === QUEUE_KEY) return mergeQueues;
  if (key.startsWith(WEEK_KEY_PREFIX)) return keepCurrent;
  return undefined;
}

/**
 * Range dans `space` la File d'envoi et l'état local des semaines laissés sous les clés fixes de
 * la version d'avant l'issue #68 (`file-envoi`, `semaine:<lundi>`), une clé après l'autre :
 * l'espace est écrit d'abord, puis l'ancienne clé retirée. Interrompue, elle ne perd rien ;
 * rejouée, elle rend le même état, chaque jour une seule fois dans la file.
 *
 * @throws l'erreur du stockage, à la première lecture, écriture ou retrait qui échoue.
 */
async function adoptLegacyKeys(
  device: DeviceStorage,
  space: KeyValueStorage,
): Promise<void> {
  for (const key of await device.getAllKeys()) {
    const merge = mergeOf(key);
    if (merge === undefined) continue;
    const legacy = await device.getItem(key);
    if (legacy !== null) {
      await space.setItem(key, merge(legacy, await space.getItem(key)));
    }
    await device.removeItem(key);
  }
}

/**
 * Ouvre l'espace local d'un jeton : un stockage clé-valeur dont chaque clé est rangée sur
 * `device` sous le préfixe `espace:<empreinte du jeton>:`.
 *
 * La première ouverture sur `device` reprend d'abord, dans cet espace, les données des anciennes
 * clés fixes ({@link adoptLegacyKeys}), et l'espace ne s'ouvre qu'une fois la reprise faite : rien
 * ne s'y lit ni ne s'y écrit avant. Les ouvertures suivantes, de ce jeton ou d'un autre, attendent
 * la même reprise, sans la refaire. Sans jeton, personne n'ouvre d'espace : les anciennes clés
 * restent telles quelles.
 *
 * L'app et son widget peuvent la tenter tous les deux. Le processus de l'app vivant, ils tournent
 * dans le même contexte JS (la tâche du widget prend le `ReactHost` de l'application,
 * `HeadlessJsTaskWorker.java` de `react-native-android-widget` 0.26.0, lu le 2026-11-25) : ils
 * partagent la même reprise. Un processus arrêté pendant la reprise la laisse à moitié faite ; le
 * suivant la rejoue sur un espace où rien d'autre qu'elle n'a encore écrit.
 *
 * @param device - Le stockage de l'appareil.
 * @param token - Le jeton, qui n'est jamais rangé.
 * @param digest - L'empreinte d'un texte, en hexadécimal.
 * @returns L'espace du jeton, le même objet pour un même jeton et un même `device`.
 * @throws l'erreur de l'empreinte, ou celle du stockage si la reprise échoue : l'espace ne s'ouvre
 *   pas, et la reprise se retente à l'ouverture suivante.
 */
export async function openSpace(
  device: DeviceStorage,
  token: string,
  digest: (text: string) => Promise<string>,
): Promise<KeyValueStorage> {
  const space = spaceOf(device, `espace:${await digest(token)}:`);
  let adoption = adoptions.get(device);
  if (adoption === undefined) {
    adoption = adoptLegacyKeys(device, space);
    adoptions.set(device, adoption);
    void adoption.catch(() => adoptions.delete(device));
  }
  await adoption;
  return space;
}
