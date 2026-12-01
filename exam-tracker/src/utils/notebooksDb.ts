import {
  createNotebook,
  DEFAULT_NOTEBOOKS,
  normalizeNotebook,
  type Notebook,
} from './notebooks'

const DB_NAME = 'exampulse-notebooks-v1'
const DB_VERSION = 1
const STORE = 'notebooks'
const SEEDED_KEY = 'exampulse-notebooks-seeded-v1'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('notebooks IDB open failed'))
  })
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('notebooks IDB request failed'))
  })
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('notebooks tx failed'))
    tx.onabort = () => reject(tx.error ?? new Error('notebooks tx aborted'))
  })
}

export async function listNotebooks(): Promise<Notebook[]> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readonly')
  const rows = (await reqToPromise(tx.objectStore(STORE).getAll())) as Notebook[]
  await txDone(tx)
  db.close()
  return rows.map(normalizeNotebook).sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
    return b.updatedAt.localeCompare(a.updatedAt)
  })
}

export async function putNotebook(nb: Notebook): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readwrite')
  tx.objectStore(STORE).put(normalizeNotebook(nb))
  await txDone(tx)
  db.close()
}

export async function putNotebooksBulk(rows: Notebook[]): Promise<void> {
  if (!rows.length) return
  const db = await openDb()
  const tx = db.transaction(STORE, 'readwrite')
  for (const r of rows) tx.objectStore(STORE).put(normalizeNotebook(r))
  await txDone(tx)
  db.close()
}

export async function deleteNotebook(id: string): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readwrite')
  tx.objectStore(STORE).delete(id)
  await txDone(tx)
  db.close()
}

/** Seed starter notebooks once per browser. */
export async function ensureNotebookSeed(): Promise<Notebook[]> {
  const existing = await listNotebooks()
  if (existing.length) return existing
  try {
    if (localStorage.getItem(SEEDED_KEY)) return existing
  } catch {
    /* ignore */
  }
  const now = new Date().toISOString()
  const rows = DEFAULT_NOTEBOOKS.map((d) =>
    createNotebook({
      ...d,
      createdAt: now,
      updatedAt: now,
    } as Partial<Notebook>),
  )
  await putNotebooksBulk(rows)
  try {
    localStorage.setItem(SEEDED_KEY, '1')
  } catch {
    /* ignore */
  }
  return rows
}
