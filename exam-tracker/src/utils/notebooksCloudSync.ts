/** Firebase sync for notebooks (note organisation). */

import {
  collection,
  doc,
  getDocs,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore'
import { getFirebaseDb } from '../lib/firebase'
import { getCloudUser } from '../lib/cloudSync'
import { normalizeNotebook, type Notebook } from './notebooks'
import {
  listNotebooks,
  putNotebooksBulk,
} from './notebooksDb'

let timer: ReturnType<typeof setTimeout> | null = null

export async function pushNotebooksToCloud(
  rows?: Notebook[],
): Promise<number> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return 0
  const list = rows ?? (await listNotebooks())
  let n = 0
  for (const nb of list) {
    await setDoc(
      doc(db, 'users', uid, 'notebooks', nb.id),
      { ...normalizeNotebook(nb), deleted: false, cloudUpdatedAt: serverTimestamp() },
      { merge: true },
    )
    n += 1
  }
  return n
}

export function scheduleNotebooksCloudSave(nb?: Notebook) {
  if (!getCloudUser()) return
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    void (async () => {
      try {
        if (nb) await pushNotebooksToCloud([nb])
        else await pushNotebooksToCloud()
      } catch (e) {
        console.warn('Notebooks cloud sync failed', e)
      }
    })()
  }, 800)
}

export async function syncNotebooksFromCloud(): Promise<number> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return 0
  const snap = await getDocs(collection(db, 'users', uid, 'notebooks'))
  if (snap.empty) return 0

  const local = await listNotebooks()
  const map = new Map(local.map((n) => [n.id, n]))
  let changed = 0
  const merged: Notebook[] = []

  for (const row of snap.docs) {
    const raw = row.data() as Notebook & { deleted?: boolean }
    if (raw.deleted) continue
    const cloud = normalizeNotebook({ ...raw, id: row.id })
    const prev = map.get(row.id)
    if (!prev || cloud.updatedAt >= prev.updatedAt) {
      if (!prev || prev.updatedAt !== cloud.updatedAt) changed += 1
      merged.push(cloud)
    } else {
      merged.push(prev)
    }
    map.delete(row.id)
  }
  for (const leftover of map.values()) merged.push(leftover)

  if (changed > 0 || merged.length !== local.length) {
    await putNotebooksBulk(merged)
  }
  return changed
}

export async function reconcileNotebooksCloud(): Promise<{
  pulled: number
  pushed: number
}> {
  const pulled = await syncNotebooksFromCloud()
  const pushed = await pushNotebooksToCloud()
  return { pulled, pushed }
}
