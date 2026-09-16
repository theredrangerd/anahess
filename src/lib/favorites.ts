// src/lib/favorites.ts
// Tracks favorited games by storing them in IndexedDB. Each game can be
// toggled as favorite or not, and the set of all current favorites can
// be retrieved.
import { getItem, setItem, deleteItem, getAllKeys, STORES } from './db'

export async function isFavorite(gameId: string): Promise<boolean> {
  return (await getItem<boolean>(STORES.FAVORITES, gameId)) === true
}

/** Setting `false` removes the entry entirely, so getFavoriteIds only ever lists true favorites. */
export async function setFavorite(gameId: string, value: boolean): Promise<void> {
  if (value) {
    await setItem(STORES.FAVORITES, gameId, true)
  } else {
    await deleteItem(STORES.FAVORITES, gameId)
  }
}

export async function getFavoriteIds(): Promise<Set<string>> {
  const keys = await getAllKeys(STORES.FAVORITES)
  return new Set(keys.map(String))
}
