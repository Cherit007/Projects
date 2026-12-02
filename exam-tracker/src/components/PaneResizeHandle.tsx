import type { PointerEvent as ReactPointerEvent } from 'react'

type Props = {
  /** Boundary index (0 = between pane 0 and 1) */
  index: number
  active?: boolean
  label?: string
  onResizeStart: (index: number, clientX: number) => void
  /** Double-click restores default column sizes */
  onReset?: () => void
}

/**
 * Invisible column drag handle — wide hit target, faint line on hover/drag.
 */
export function PaneResizeHandle({
  index,
  active = false,
  label = 'Resize columns',
  onResizeStart,
  onReset,
}: Props) {
  const begin = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    onResizeStart(index, e.clientX)
  }

  return (
    <button
      type="button"
      className={`pane-resize${active ? ' is-active' : ''}`}
      aria-label={label}
      title={`${label} · double-click to reset`}
      onPointerDown={begin}
      onDoubleClick={(e) => {
        e.preventDefault()
        onReset?.()
      }}
    />
  )
}
