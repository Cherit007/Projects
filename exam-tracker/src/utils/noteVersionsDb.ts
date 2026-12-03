/** Per-note version history (IndexedDB) — separate from note payloads. */

import { newNoteId, type VideoNoteBlock } from './videoNotes'

const DB_NAME = 'exampulse-note-versions-v1'
const DB_VERSION = 1
const STORE = 'versions'

export type NoteVersion = {
  id: string
  noteId: string
  createdAt: string
  label?: string
  body: string
  blocks: VideoNoteBlock[]
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        const s = db.createObjectStore(STORE, { keyPath: 'id' })
        s.createIndex('noteId', 'noteId', { unique: false })
        s.createIndex('createdAt', 'createdAt', { unique: false })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('versions IDB open failed'))
  })
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('versions IDB request failed'))
  })
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('versions tx failed'))
    tx.onabort = () => reject(tx.error ?? new Error('versions tx aborted'))
  })
}

export async function listNoteVersions(noteId: string): Promise<NoteVersion[]> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readonly')
  const idx = tx.objectStore(STORE).index('noteId')
  const rows = (await reqToPromise(idx.getAll(noteId))) as NoteVersion[]
  await txDone(tx)
  db.close()
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function pushNoteVersion(input: {
  noteId: string
  body: string
  blocks: VideoNoteBlock[]
  label?: string
  /** Keep at most N versions per note */
  keep?: number
}): Promise<NoteVersion> {
  const version: NoteVersion = {
    id: newNoteId('ver'),
    noteId: input.noteId,
    createdAt: new Date().toISOString(),
    label: input.label,
    body: input.body,
    blocks: input.blocks.map((b) => {
      if (b.type === 'text') return { ...b }
      if (b.type === 'qa') {
        return {
          ...b,
          qa: {
            ...b.qa,
            ...(b.qa.questionImage
              ? { questionImage: { ...b.qa.questionImage } }
              : {}),
            ...(b.qa.answerImage
              ? { answerImage: { ...b.qa.answerImage } }
              : {}),
          },
        }
      }
      return { ...b, image: { ...b.image } }
    }),
  }
  const db = await openDb()
  const tx = db.transaction(STORE, 'readwrite')
  tx.objectStore(STORE).put(version)
  await txDone(tx)
  db.close()

  const keep = input.keep ?? 20
  const all = await listNoteVersions(input.noteId)
  if (all.length > keep) {
    const doomed = all.slice(keep)
    const db2 = await openDb()
    const tx2 = db2.transaction(STORE, 'readwrite')
    for (const v of doomed) tx2.objectStore(STORE).delete(v.id)
    await txDone(tx2)
    db2.close()
  }
  return version
}

export async function deleteNoteVersions(noteId: string): Promise<void> {
  const all = await listNoteVersions(noteId)
  if (!all.length) return
  const db = await openDb()
  const tx = db.transaction(STORE, 'readwrite')
  for (const v of all) tx.objectStore(STORE).delete(v.id)
  await txDone(tx)
  db.close()
}
