// src/lib/db.ts
// Minimal promise-based wrapper around the browser's native IndexedDB —
// just enough for gamePersistence.ts, countryLookup.ts, favorites.ts and
// evalCache.ts to get/set/delete/list values by key across a handful of
// named object stores. No library dependency; IndexedDB's callback API is
// small enough to wrap directly. Each call opens its own connection and closes it once
// the transaction completes, rather than keeping a connection open —
// simpler than pooling, and avoids leaving a dangling connection that
// would block a later `deleteDatabase` (e.g. in tests).

const DB_NAME = 'anahess'
// Bumped whenever a store is added; onupgradeneeded below only creates the
// stores that are missing, so existing data survives every upgrade.
const DB_VERSION = 3

export const STORES = {
  GAMES: 'games',
  COUNTRIES: 'countries',
  FAVORITES: 'favorites',
  EVALS: 'evals',
} as const

export type StoreName = (typeof STORES)[keyof typeof STORES]

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      for (const name of Object.values(STORES)) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name)
        }
      }
    }
    // Another tab still holding a connection on an older version blocks the
    // upgrade, leaving this open pending until that tab lets go — possibly
    // never. Fail now instead (every caller treats storage as best-effort),
    // and if the open does succeed later, close that connection at once
    // rather than leak it.
    let settled = false
    request.onblocked = () => {
      settled = true
      reject(new Error('IndexedDB upgrade blocked by another open tab'))
    }
    request.onsuccess = () => {
      const db = request.result
      if (settled) {
        db.close()
        return
      }
      settled = true
      // Let a newer version's upgrade (from another tab) through rather
      // than blocking it for as long as this connection is open.
      db.onversionchange = () => db.close()
      resolve(db)
    }
    request.onerror = () => {
      settled = true
      reject(request.error)
    }
  })
}

async function withStore<T>(
  storeName: StoreName,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(storeName, mode)
      const request = run(tx.objectStore(storeName))
      tx.oncomplete = () => resolve(request.result)
      tx.onerror = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export function getItem<T>(storeName: StoreName, key: string): Promise<T | undefined> {
  return withStore<T>(storeName, 'readonly', (store) => store.get(key))
}

export function setItem<T>(storeName: StoreName, key: string, value: T): Promise<void> {
  return withStore(storeName, 'readwrite', (store) => store.put(value, key)).then(() => undefined)
}

export function deleteItem(storeName: StoreName, key: string): Promise<void> {
  return withStore(storeName, 'readwrite', (store) => store.delete(key)).then(() => undefined)
}

export function getAllKeys(storeName: StoreName): Promise<IDBValidKey[]> {
  return withStore(storeName, 'readonly', (store) => store.getAllKeys())
}
