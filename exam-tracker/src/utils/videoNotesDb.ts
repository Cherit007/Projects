import { normalizeVideoNote, type VideoNoteEntry } from './videoNotes'

const DB_NAME = 'exampulse-video-notes-v1'
const DB_VERSION = 1
const STORE = 'notes'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        const s = db.createObjectStore(STORE, { keyPath: 'id' })
        s.createIndex('videoId', 'videoId', { unique: false })
        s.createIndex('section', 'section', { unique: false })
        s.createIndex('libraryVideoId', 'libraryVideoId', { unique: false })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IDB open failed'))
  })
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IDB request failed'))
  })
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('IDB tx failed'))
    tx.onabort = () => reject(tx.error ?? new Error('IDB tx aborted'))
  })
}

export async function listVideoNotes(): Promise<VideoNoteEntry[]> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readonly')
  const rows = await reqToPromise(tx.objectStore(STORE).getAll())
  await txDone(tx)
  db.close()
  return (rows as VideoNoteEntry[])
    .map(normalizeVideoNote)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function listVideoNotesByVideoId(
  videoId: string,
): Promise<VideoNoteEntry[]> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readonly')
  const idx = tx.objectStore(STORE).index('videoId')
  const rows = await reqToPromise(idx.getAll(videoId))
  await txDone(tx)
  db.close()
  return (rows as VideoNoteEntry[])
    .map(normalizeVideoNote)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function listVideoNotesBySection(
  section: string,
): Promise<VideoNoteEntry[]> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readonly')
  const idx = tx.objectStore(STORE).index('section')
  const rows = await reqToPromise(idx.getAll(section))
  await txDone(tx)
  db.close()
  return (rows as VideoNoteEntry[])
    .map(normalizeVideoNote)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function getVideoNote(
  id: string,
): Promise<VideoNoteEntry | null> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readonly')
  const row = await reqToPromise(tx.objectStore(STORE).get(id))
  await txDone(tx)
  db.close()
  return row ? normalizeVideoNote(row as VideoNoteEntry) : null
}

export async function putVideoNote(note: VideoNoteEntry): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readwrite')
  tx.objectStore(STORE).put(normalizeVideoNote(note))
  await txDone(tx)
  db.close()
}

export async function putVideoNotesBulk(notes: VideoNoteEntry[]): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readwrite')
  const store = tx.objectStore(STORE)
  for (const n of notes) store.put(normalizeVideoNote(n))
  await txDone(tx)
  db.close()
}

export async function deleteVideoNote(id: string): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readwrite')
  tx.objectStore(STORE).delete(id)
  await txDone(tx)
  db.close()
}
