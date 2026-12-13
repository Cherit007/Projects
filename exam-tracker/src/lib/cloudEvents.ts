/** Cross-hook signal when cloud reconcile finishes writing IDB / progress. */

export const CLOUD_RECONCILED_EVENT = 'exampulse-cloud-reconciled'

export type CloudReconciledDetail = {
  uid: string
  notesPulled?: number
  notebooksPulled?: number
  pdfsPulled?: number
}

/** Sticky so hooks that mount after Sync still re-read IDB. */
let lastDetail: CloudReconciledDetail | null = null

export function emitCloudReconciled(detail: CloudReconciledDetail) {
  lastDetail = detail
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent(CLOUD_RECONCILED_EVENT, { detail }),
  )
}

export function onCloudReconciled(
  handler: (detail: CloudReconciledDetail) => void,
): () => void {
  if (typeof window === 'undefined') return () => undefined
  // Late subscribers (Notes/PDF hooks mounting after login hydrate) must
  // still refresh — otherwise the other device looks empty until hard reload.
  if (lastDetail) {
    try {
      handler(lastDetail)
    } catch {
      /* ignore */
    }
  }
  const listener = (e: Event) => {
    const detail = (e as CustomEvent<CloudReconciledDetail>).detail
    if (detail) handler(detail)
  }
  window.addEventListener(CLOUD_RECONCILED_EVENT, listener)
  return () => window.removeEventListener(CLOUD_RECONCILED_EVENT, listener)
}
