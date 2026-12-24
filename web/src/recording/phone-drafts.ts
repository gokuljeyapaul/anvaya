import type { Draft, DraftStore } from './outbox'

const DATABASE = 'anvaya'
const TABLE = 'drafts'

/** Keeps recordings in the browser's own database, which survives a closed page or a restart. */
export function createPhoneDrafts(): DraftStore {
  return {
    save: async (key, draft) => {
      await inTable('readwrite', (table) => table.put(draft, key))
    },
    load: async (key) => ((await inTable('readonly', (table) => table.get(key))) as Draft | undefined) ?? null,
    remove: async (key) => {
      await inTable('readwrite', (table) => table.delete(key))
    },
  }
}

/** Resolves only once the browser says the change is safely stored. */
async function inTable(mode: IDBTransactionMode, work: (table: IDBObjectStore) => IDBRequest): Promise<unknown> {
  const db = await open()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(TABLE, mode)
      const request = work(transaction.objectStore(TABLE))
      transaction.oncomplete = () => {
        resolve(request.result)
      }
      transaction.onabort = () => {
        reject(transaction.error ?? new Error('The browser refused to store the recording'))
      }
    })
  } finally {
    db.close()
  }
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(TABLE)
    }
    request.onsuccess = () => {
      resolve(request.result)
    }
    request.onerror = () => {
      reject(request.error ?? new Error('The browser has no storage'))
    }
  })
}
