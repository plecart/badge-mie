/**
 * L'espace local d'un jeton sur le téléphone : {@link openSpace} sur `AsyncStorage`, l'empreinte
 * SHA-256 du jeton calculée par `expo-crypto` (issue #68, « Décisions »). L'app et son widget
 * ouvrent leurs espaces par ici seulement : un même jeton y rend le même objet, dont la File
 * d'envoi et l'état local des semaines sérialisent les écritures de l'un avec celles de l'autre,
 * et la reprise des anciennes clés s'y fait avant toute lecture de l'espace.
 *
 * Adaptateur mince, non testé, comme `./token-vault` : aucun module testé ne l'importe, car
 * `expo-crypto` est un module natif. `digestStringAsync` rend l'empreinte en hexadécimal par
 * défaut (`build/Crypto.js` et `android/src/main/java/expo/modules/crypto/CryptoModule.kt`
 * d'`expo-crypto` 58.0.9, lus le 2026-12-06).
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";
import { openSpace } from "./local-space";
import type { KeyValueStorage } from "./week-store";

/**
 * Ouvre l'espace local d'un jeton ({@link openSpace}).
 *
 * @param token - Le jeton du coffre, ou celui qu'on vient de saisir.
 * @returns L'espace du jeton, une fois les anciennes clés reprises.
 * @throws comme {@link openSpace}, si l'empreinte ou la reprise échoue.
 */
export function tokenSpace(token: string): Promise<KeyValueStorage> {
  return openSpace(AsyncStorage, token, (text) =>
    digestStringAsync(CryptoDigestAlgorithm.SHA256, text),
  );
}
