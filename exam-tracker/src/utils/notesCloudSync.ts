/**
 * Lightweight Firebase notes sync — text + metadata only (no image blobs).
 * Full image-bearing notes stay in IndexedDB / combined local backup.
 */

import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore'
import { getFirebaseDb } from '../lib/firebase'
import { getCloudUser } from '../lib/cloudSync'
import { notePlainText } from './noteKnowledge'
import { noteTitle, type VideoNoteEntry } from './videoNotes'

export type CloudNoteMeta = {
  id: string
  title: string
  kind?: string
  topicIds?: string[]
  videoId: string
  updatedAt: string
  starred?: boolean
  archived?: boolean
  /** Truncated plain text for search / restore hints */
  preview: string
}

function toMeta(n: VideoNoteEntry): CloudNoteMeta {
  return {
    id: n.id,
    title: noteTitle(n),
    kind: n.kind,
    topicIds: n.topicIds,
    videoId: n.videoId,
    updatedAt: n.updatedAt,
    starred: n.starred,
    archived: n.archived,
    preview: notePlainText(n).slice(0, 2000),
  }
}

export async function pushNotesMetaToCloud(
  notes: VideoNoteEntry[],
): Promise<number> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) throw new Error('Sign in with Google first.')
  const active = notes.filter((n) => !n.trashedAt)
  const metas = active.map(toMeta)
  await setDoc(
    doc(db, 'users', uid, 'meta', 'notesIndex'),
    {
      updatedAt: serverTimestamp(),
      count: metas.length,
      notes: metas,
    },
    { merge: true },
  )
  return metas.length
}

export async function pullNotesMetaFromCloud(): Promise<CloudNoteMeta[]> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) throw new Error('Sign in with Google first.')
  const snap = await getDoc(doc(db, 'users', uid, 'meta', 'notesIndex'))
  if (!snap.exists()) return []
  const data = snap.data() as { notes?: CloudNoteMeta[] }
  return Array.isArray(data.notes) ? data.notes : []
}
