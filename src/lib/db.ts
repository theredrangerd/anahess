// src/lib/db.ts
// Minimal promise-based wrapper around the browser's native IndexedDB —
// just enough for gamePersistence.ts, countryLookup.ts, favorites.ts and
// evalCache.ts to get/set/delete/list values by key across a handful of
// named object stores. No library dependency; IndexedDB's callback API is
// small enough to wrap directly. One connection is opened lazily and shared
// by every call (opening is the slow part, and the eval cache alone makes
// several calls per analyzed move). It never blocks anyone else: it closes
// itself the moment another tab wants to upgrade the database or a
// `deleteDatabase` (e.g. in tests) is requested, and the next call simply
// opens a fresh one.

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

/** The shared connection (or the open still in progress); null when there is none. */
let dbPromise: Promise<IDBDatabase> | null = null

function getDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  const promise: Promise<IDBDatabase> = openDb(() => {
    if (dbPromise === promise) dbPromise = null
  })
  dbPromise = promise
  // A failed open (blocked upgrade, storage unavailable) must not stick:
  // forget it so the next call tries again.
  promise.catch(() => {
    if (dbPromise === promise) dbPromise = null
  })
  return promise
}

/** `onGone` runs when the connection is closed from outside and must no longer be reused. */
function openDb(onGone: () => void): Promise<IDBDatabase> {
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
      db.onversionchange = () => {
        db.close()
        onGone()
      }
      // The browser can also drop a connection on its own (storage cleared,
      // quota eviction) — same treatment.
      db.onclose = onGone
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
  // One retry: the shared connection can be closed (another tab upgrading,
  // a deleteDatabase) in the gap between getDb() and starting the
  // transaction, which throws InvalidStateError. The retry opens a fresh one.
  for (let attempt = 0; ; attempt++) {
    const pending = getDb()
    const db = await pending
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode)
        const request = run(tx.objectStore(storeName))
        tx.oncomplete = () => resolve(request.result)
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'))
      })
    } catch (error) {
      const closedUnderUs = error instanceof DOMException && error.name === 'InvalidStateError'
      if (!closedUnderUs || attempt > 0) throw error
      if (dbPromise === pending) dbPromise = null
    }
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
