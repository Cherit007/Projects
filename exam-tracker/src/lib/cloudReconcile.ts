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
}

export async function reconcileAllCloud(
  uid: string,
): Promise<CloudReconcileResult> {
  const pdfs = await reconcilePdfsCloud(uid)
  const notes = await reconcileNotesCloud()
  const notebooks = await reconcileNotebooksCloud()
  const qbank = await reconcileQbankCloud()
  return { pdfs, notes, notebooks, qbank }
}
