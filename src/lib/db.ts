// src/lib/db.ts
// Minimal promise-based wrapper around the browser's native IndexedDB —
// just enough for gamePersistence.ts, countryLookup.ts, and favorites.ts to
// get/set/delete/list values by key across a handful of named object
// stores. No library dependency; IndexedDB's callback API is small enough
// to wrap directly. Each call opens its own connection and closes it once
// the transaction completes, rather than keeping a connection open —
// simpler than pooling, and avoids leaving a dangling connection that
// would block a later `deleteDatabase` (e.g. in tests).

const DB_NAME = 'anahess'
const DB_VERSION = 2

export const STORES = {
  GAMES: 'games',
  COUNTRIES: 'countries',
  FAVORITES: 'favorites',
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
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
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
