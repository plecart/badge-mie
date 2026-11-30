/** Les stockages clé-valeur des tests, sans `AsyncStorage`. */

import type { KeyValueStorage } from "./week-store";

/** Rend un stockage clé-valeur en mémoire, vide au départ. */
export function memoryStorage(): KeyValueStorage {
  const items = new Map<string, string>();
  return {
    getItem: async (key) => items.get(key) ?? null,
    setItem: async (key, value) => {
      items.set(key, value);
    },
  };
}

/**
 * Rend un stockage en mémoire dont chaque lecture rend l'état du moment où elle part, une tâche plus
 * tard : deux lectures-écritures qui se chevauchent y lisent le même état.
 */
export function lateReadStorage(): KeyValueStorage {
  const memory = memoryStorage();
  return {
    getItem: async (key) => {
      const text = await memory.getItem(key);
      await new Promise((resolve) => setTimeout(resolve, 0));
      return text;
    },
    setItem: memory.setItem,
  };
}

/** Rend un stockage qui lit `text` sous toute clé, et dont l'écriture n'a pas d'effet. */
export function storageHolding(text: string | null): KeyValueStorage {
  return { getItem: async () => text, setItem: async () => {} };
}
