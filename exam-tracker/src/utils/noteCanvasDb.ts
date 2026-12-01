import {
  createEmptyBoard,
  normalizeBoard,
  type CanvasBoard,
} from './noteCanvas'

const DB_NAME = 'exampulse-note-canvas-v1'
const DB_VERSION = 1
const STORE = 'boards'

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
    req.onerror = () => reject(req.error ?? new Error('canvas IDB open failed'))
  })
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('canvas IDB request failed'))
  })
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('canvas tx failed'))
    tx.onabort = () => reject(tx.error ?? new Error('canvas tx aborted'))
  })
}

export async function listCanvasBoards(): Promise<CanvasBoard[]> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readonly')
  const rows = (await reqToPromise(tx.objectStore(STORE).getAll())) as CanvasBoard[]
  await txDone(tx)
  db.close()
  return rows.map(normalizeBoard).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function getCanvasBoard(id: string): Promise<CanvasBoard | null> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readonly')
  const row = (await reqToPromise(tx.objectStore(STORE).get(id))) as
    | CanvasBoard
    | undefined
  await txDone(tx)
  db.close()
  return row ? normalizeBoard(row) : null
}

export async function putCanvasBoard(board: CanvasBoard): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readwrite')
  tx.objectStore(STORE).put(
    normalizeBoard({ ...board, updatedAt: new Date().toISOString() }),
  )
  await txDone(tx)
  db.close()
}

export async function ensureDefaultCanvas(): Promise<CanvasBoard> {
  const all = await listCanvasBoards()
  if (all[0]) return all[0]
  const board = createEmptyBoard('Indian Polity map')
  board.nodes = [
    {
      id: 'n-hub',
      kind: 'concept',
      x: 320,
      y: 220,
      w: 200,
      h: 80,
      title: 'Indian Polity',
      color: '#0d6b5c',
    },
    {
      id: 'n-fr',
      kind: 'concept',
      x: 80,
      y: 80,
      w: 170,
      h: 70,
      title: 'Fundamental Rights',
      color: '#1f7a4d',
    },
    {
      id: 'n-dp',
      kind: 'concept',
      x: 560,
      y: 70,
      w: 170,
      h: 70,
      title: 'Directive Principles',
      color: '#c47a2c',
    },
    {
      id: 'n-jud',
      kind: 'concept',
      x: 560,
      y: 340,
      w: 150,
      h: 70,
      title: 'Judiciary',
      color: '#2a6f97',
    },
    {
      id: 'n-par',
      kind: 'concept',
      x: 90,
      y: 360,
      w: 150,
      h: 70,
      title: 'Parliament',
      color: '#3d4f4a',
    },
  ]
  board.edges = [
    { id: 'e1', from: 'n-hub', to: 'n-fr' },
    { id: 'e2', from: 'n-hub', to: 'n-dp' },
    { id: 'e3', from: 'n-hub', to: 'n-jud' },
    { id: 'e4', from: 'n-hub', to: 'n-par' },
  ]
  await putCanvasBoard(board)
  return board
}
