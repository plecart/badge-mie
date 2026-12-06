/** Les stockages clé-valeur des tests, sans `AsyncStorage`, et l'empreinte de leurs espaces. */

import { createHash } from "node:crypto";
import type { DeviceStorage } from "./local-space";
import type { KeyValueStorage } from "./week-store";

/** Rend un stockage clé-valeur en mémoire, vide au départ. */
export function memoryStorage(): DeviceStorage {
  const items = new Map<string, string>();
  return {
    getItem: async (key) => items.get(key) ?? null,
    setItem: async (key, value) => {
      items.set(key, value);
    },
    getAllKeys: async () => [...items.keys()],
    removeItem: async (key) => {
      items.delete(key);
    },
  };
}

/**
 * Rend un stockage en mémoire dont chaque lecture rend l'état du moment où elle part, une tâche plus
 * tard : deux lectures-écritures qui se chevauchent y lisent le même état.
 */
export function lateReadStorage(): DeviceStorage {
  const memory = memoryStorage();
  return {
    ...memory,
    getItem: async (key) => {
      const text = await memory.getItem(key);
      await new Promise((resolve) => setTimeout(resolve, 0));
      return text;
    },
  };
}

/** Rend un stockage qui lit `text` sous toute clé, et dont l'écriture n'a pas d'effet. */
export function storageHolding(text: string | null): KeyValueStorage {
  return { getItem: async () => text, setItem: async () => {} };
}

/** L'empreinte SHA-256 d'un texte, de ses octets UTF-8, en hexadécimal minuscule, par Node. */
export async function sha256(text: string): Promise<string> {
  return createHash("sha256").update(text).digest("hex");
}
