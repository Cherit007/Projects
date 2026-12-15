/** One-shot reconcile of all ExamPulse cloud collections for a signed-in user. */

import { reconcileNotesCloud } from '../utils/notesCloudSync'
import { reconcileNotebooksCloud } from '../utils/notebooksCloudSync'
import { reconcileQbankCloud } from '../utils/qbankCloudSync'
import { reconcilePdfsCloud } from './pdfCloud'

export type CloudReconcileResult = {
  pdfs: { pulled: number; pushed: number }
  notes: { pulled: number; pushed: number }
  notebooks: { pulled: number; pushed: number }
  qbank: {
    pulledQ: number
    pulledA: number
    pushedQ: number
    pushedA: number
  }
  errors: string[]
}

function friendlyCloudError(label: string, e: unknown): string {
  const code = (e as { code?: string })?.code ?? ''
  const raw = e instanceof Error ? e.message : String(e)
  if (
    code === 'permission-denied' ||
    /insufficient.?permissions|permission.?denied/i.test(raw)
  ) {
    return `${label}: permission denied — in Firebase Console → Firestore → Rules, paste exam-tracker/firestore.rules and Publish (subcollections like notes need their own allow rules)`
  }
  return `${label}: ${code ? `${code} — ` : ''}${raw}`
}

async function safe<T>(
  label: string,
  run: () => Promise<T>,
  fallback: T,
  errors: string[],
): Promise<T> {
  try {
    return await run()
  } catch (e) {
    console.warn(`Cloud reconcile failed: ${label}`, e)
    errors.push(friendlyCloudError(label, e))
    return fallback
  }
}

/**
 * Pull/push each collection independently so a PDF/Storage failure on mobile
 * cannot block notes, notebooks, or the practice bank from reflecting.
 */
export async function reconcileAllCloud(
  uid: string,
): Promise<CloudReconcileResult> {
  const errors: string[] = []
  // Notes first — highest user expectation on phone; don't wait on large PDFs
  const notes = await safe(
    'notes',
    () => reconcileNotesCloud(),
    { pulled: 0, pushed: 0 },
    errors,
  )
  const notebooks = await safe(
    'notebooks',
    () => reconcileNotebooksCloud(),
    { pulled: 0, pushed: 0 },
    errors,
  )
  const pdfs = await safe(
    'pdfs',
    () => reconcilePdfsCloud(uid),
    { pulled: 0, pushed: 0 },
    errors,
  )
  const qbank = await safe(
    'qbank',
    () => reconcileQbankCloud(),
    {
      pulledQ: 0,
      pulledA: 0,
      pushedQ: 0,
      pushedA: 0,
      catalogAdded: 0,
    },
    errors,
  )
  return { pdfs, notes, notebooks, qbank, errors }
}
