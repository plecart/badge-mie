/**
 * Le cache du réglage sur le téléphone : la durée de la journée de travail, lue sur le serveur et
 * gardée pour s'afficher avant sa réponse, ou à sa place sans réseau — 510 minutes tant qu'aucune
 * n'a été lue (issue #69, critère « Hors ligne »). Une valeur unique, sans historique : elle vaut
 * pour toutes les semaines affichées, passées comprises (issue #69, « Décisions », 2026-12-09).
 * Seule la valeur du serveur est crue : une écriture refusée ne touche pas au cache, et rien n'est
 * mis en attente (issue #69, « Décisions », « Sans réseau, l'enregistrement est refusé »).
 *
 * Le stockage est injecté : dans l'application, l'espace local du jeton (`./local-space`), qui
 * sépare le réglage d'un jeton de celui d'un autre ; un stockage en mémoire dans les tests.
 */

import { DEFAULT_WORKDAY_MINUTES } from "@badge-mie/week";
import { parseSettings, TokenRejectedError } from "./api";
import type { KeyValueStorage } from "./week-store";

/** La clé du réglage dans l'espace du jeton, rangé au format de `GET /reglages`, `{ journee }`. */
const SETTINGS_KEY = "reglages";

/**
 * Le nombre d'enregistrements réussis de chaque espace, depuis le lancement : une lecture qui en
 * voit passer un entre son départ et sa réponse ({@link loadWorkday}) a pu lire la valeur d'avant.
 */
const savesBySpace = new WeakMap<KeyValueStorage, number>();

/** Rend le nombre d'enregistrements réussis d'un espace, depuis le lancement. */
function savesOf(storage: KeyValueStorage): number {
  return savesBySpace.get(storage) ?? 0;
}

/**
 * Range la durée de la journée dans le cache. Une écriture manquée ne lève pas : elle suit une
 * lecture ou une écriture réussie sur le serveur, qui a donc la valeur, et la lecture suivante la
 * rapporte.
 */
async function cacheWorkday(
  storage: KeyValueStorage,
  minutes: number,
): Promise<void> {
  try {
    await storage.setItem(SETTINGS_KEY, JSON.stringify({ journee: minutes }));
  } catch {
    // Le cache garde sa valeur précédente jusqu'à la lecture suivante.
  }
}

/**
 * Lit la durée de la journée gardée en cache, celle que l'écran affiche à son ouverture.
 *
 * @param storage - L'espace local du jeton.
 * @returns La durée en minutes ; {@link DEFAULT_WORKDAY_MINUTES} pour un cache absent, qui n'est
 *   pas du JSON, qui n'est pas de la forme `{ journee }` ({@link parseSettings}), ou qui ne se lit
 *   pas. Ne lève jamais.
 */
export async function readCachedWorkday(
  storage: KeyValueStorage,
): Promise<number> {
  let cached: number | null = null;
  try {
    const text = await storage.getItem(SETTINGS_KEY);
    if (text !== null) cached = parseSettings(JSON.parse(text));
  } catch {
    // Un stockage qui ne se lit pas, ou un texte qui n'est pas du JSON : rien en cache.
  }
  return cached ?? DEFAULT_WORKDAY_MINUTES;
}

/**
 * Charge la durée de la journée depuis le serveur : réussie, la lecture est affichée, puis gardée
 * en cache. La valeur en cache n'est pas affichée ici : l'appelant l'a déjà, de
 * {@link readCachedWorkday}.
 *
 * Une lecture qui voit réussir un {@link saveWorkday} du même espace entre son départ et sa réponse
 * n'affiche ni ne garde rien : partie avant l'écriture, ou pendant, elle a pu lire la valeur
 * d'avant. Un enregistrement refusé ne l'écarte pas : la valeur du serveur reste la seule crue.
 *
 * @param dependencies.storage - L'espace local du jeton.
 * @param dependencies.read - La lecture du réglage sur le serveur, jeton compris.
 * @param show - Affiche la durée lue, en minutes.
 * @throws {TokenRejectedError} si le serveur refuse le jeton, seule erreur qui remonte ; le cache
 *   n'est pas touché. Toute autre panne — serveur injoignable, autre échec de la lecture —
 *   n'affiche rien et laisse le cache tel quel ; un cache qui ne s'écrit pas n'empêche pas
 *   d'afficher la valeur lue.
 */
export async function loadWorkday(
  {
    storage,
    read,
  }: {
    storage: KeyValueStorage;
    read: () => Promise<number>;
  },
  show: (minutes: number) => void,
): Promise<void> {
  const saves = savesOf(storage);
  try {
    const minutes = await read();
    if (savesOf(storage) !== saves) return;
    // Affichée et confiée au cache dans la même tâche que la vérification : un enregistrement ne
    // peut pas s'y glisser entre les deux.
    show(minutes);
    await cacheWorkday(storage, minutes);
  } catch (error) {
    if (error instanceof TokenRejectedError) throw error;
  }
}

/**
 * Enregistre une nouvelle durée de la journée : sur le serveur d'abord, puis, réussie, dans le
 * cache, en écartant les lectures du même espace encore en cours ({@link loadWorkday}). Refusée,
 * rien n'est gardé ni mis en attente.
 *
 * @param dependencies.storage - L'espace local du jeton.
 * @param dependencies.write - L'écriture du réglage sur le serveur, jeton compris.
 * @param minutes - La nouvelle durée, un entier de 1 à 1440.
 * @throws l'erreur de `write`, telle quelle — {@link TokenRejectedError}, serveur injoignable… — ;
 *   le cache n'est pas touché. Un cache qui ne s'écrit pas ne fait pas échouer l'enregistrement :
 *   le serveur a la valeur, et la lecture suivante ({@link loadWorkday}) la rapporte.
 */
export async function saveWorkday(
  {
    storage,
    write,
  }: {
    storage: KeyValueStorage;
    write: (minutes: number) => Promise<void>;
  },
  minutes: number,
): Promise<void> {
  await write(minutes);
  savesBySpace.set(storage, savesOf(storage) + 1);
  await cacheWorkday(storage, minutes);
}
