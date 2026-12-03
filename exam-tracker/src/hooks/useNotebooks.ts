import { useCallback, useEffect, useState } from 'react'
import { onCloudReconciled } from '../lib/cloudEvents'
import {
  createNotebook,
  type Notebook,
} from '../utils/notebooks'
import {
  deleteNotebook,
  ensureNotebookSeed,
  listNotebooks,
  putNotebook,
} from '../utils/notebooksDb'
import { scheduleNotebooksCloudSave } from '../utils/notebooksCloudSync'

export function useNotebooks() {
  const [notebooks, setNotebooks] = useState<Notebook[]>([])
  const [ready, setReady] = useState(false)

  const refresh = useCallback(async () => {
    const rows = await ensureNotebookSeed()
    setNotebooks(await listNotebooks().catch(() => rows))
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        await refresh()
      } finally {
        if (!cancelled) setReady(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [refresh])

  useEffect(() => {
    return onCloudReconciled(() => {
      void refresh().catch(() => {
        /* keep existing */
      })
    })
  }, [refresh])

  const addNotebook = useCallback(async (title?: string) => {
    const nb = createNotebook({ title, pinned: false })
    await putNotebook(nb)
    setNotebooks((prev) => [nb, ...prev])
    scheduleNotebooksCloudSave(nb)
    return nb
  }, [])

  const updateNotebook = useCallback(async (id: string, patch: Partial<Notebook>) => {
    const existing = notebooks.find((n) => n.id === id)
    if (!existing) throw new Error('Notebook not found')
    const next = {
      ...existing,
      ...patch,
      id,
      updatedAt: new Date().toISOString(),
    }
    await putNotebook(next)
    setNotebooks((prev) => prev.map((n) => (n.id === id ? next : n)))
    scheduleNotebooksCloudSave(next)
    return next
  }, [notebooks])

  const removeNotebook = useCallback(async (id: string) => {
    await deleteNotebook(id)
    setNotebooks((prev) => prev.filter((n) => n.id !== id))
    scheduleNotebooksCloudSave()
  }, [])

  return {
    ready,
    notebooks,
    refresh,
    addNotebook,
    updateNotebook,
    removeNotebook,
  }
}
