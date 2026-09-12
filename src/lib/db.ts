// src/lib/db.ts
// Minimal promise-based wrapper around the browser's native IndexedDB —
// just enough for gamePersistence.ts to get/set/delete a value by key in
// a single object store. No library dependency; IndexedDB's callback API
// is small enough to wrap directly. Each call opens its own connection
// and closes it once the transaction completes, rather than keeping a
// connection open — simpler than pooling, and avoids leaving a dangling
// connection that would block a later `deleteDatabase` (e.g. in tests).

const DB_NAME = 'anahess'
const DB_VERSION = 1
const STORE_NAME = 'games'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode)
      const request = run(tx.objectStore(STORE_NAME))
      tx.oncomplete = () => resolve(request.result)
      tx.onerror = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export function getItem<T>(key: string): Promise<T | undefined> {
  return withStore('readonly', (store) => store.get(key))
}

export function setItem<T>(key: string, value: T): Promise<void> {
  return withStore('readwrite', (store) => store.put(value, key)).then(() => undefined)
}

export function deleteItem(key: string): Promise<void> {
  return withStore('readwrite', (store) => store.delete(key)).then(() => undefined)
}
