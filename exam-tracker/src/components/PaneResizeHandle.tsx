import type { PointerEvent as ReactPointerEvent } from 'react'

type Props = {
  /** Boundary index (0 = between pane 0 and 1) */
  index: number
  active?: boolean
  label?: string
  /** `column` = side-by-side (col-resize); `row` = stacked (row-resize) */
  orientation?: 'column' | 'row'
  onResizeStart: (index: number, clientPos: number) => void
  /** Double-click restores default sizes */
  onReset?: () => void
}

/**
 * Invisible pane drag handle — wide hit target, faint line on hover/drag.
 */
export function PaneResizeHandle({
  index,
  active = false,
  label = 'Resize columns',
  orientation = 'column',
  onResizeStart,
  onReset,
}: Props) {
  const begin = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    onResizeStart(index, orientation === 'row' ? e.clientY : e.clientX)
  }

  return (
    <button
      type="button"
      className={`pane-resize${orientation === 'row' ? ' pane-resize--row' : ''}${
        active ? ' is-active' : ''
      }`}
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
