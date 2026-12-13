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

export async function syncNotebooksFromCloud(
  existingSnap?: Awaited<ReturnType<typeof getDocs>>,
): Promise<number> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return 0
  const snap =
    existingSnap ?? (await getDocs(collection(db, 'users', uid, 'notebooks')))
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

/** Push only notebooks missing on cloud or newer locally. */
export async function pushNotebooksNeedingCloud(
  existingSnap?: Awaited<ReturnType<typeof getDocs>>,
): Promise<number> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return 0
  const snap =
    existingSnap ?? (await getDocs(collection(db, 'users', uid, 'notebooks')))
  const cloudUpdated = new Map<string, string>()
  for (const row of snap.docs) {
    const raw = row.data() as Notebook & { deleted?: boolean }
    if (raw.deleted) continue
    cloudUpdated.set(row.id, raw.updatedAt || '')
  }
  const local = await listNotebooks()
  const need = local.filter((nb) => {
    const remoteAt = cloudUpdated.get(nb.id)
    return remoteAt == null || remoteAt < nb.updatedAt
  })
  if (!need.length) return 0
  return pushNotebooksToCloud(need)
}

export async function reconcileNotebooksCloud(): Promise<{
  pulled: number
  pushed: number
}> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return { pulled: 0, pushed: 0 }
  const snap = await getDocs(collection(db, 'users', uid, 'notebooks'))
  const pulled = await syncNotebooksFromCloud(snap)
  const pushed = await pushNotebooksNeedingCloud(snap)
  return { pulled, pushed }
}
