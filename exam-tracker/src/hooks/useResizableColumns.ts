import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react'

export type ColumnBreaks = number[]

type Options = {
  /** localStorage key */
  storageKey: string
  /**
   * Breakpoints as % from the left/top edge of the container.
   * Length = number of resizable boundaries (panes - 1).
   * Example Notes defaults: [16, 40] → 16% | 24% | rest
   */
  defaults: ColumnBreaks
  /** Min size % for each pane (including the last flex pane) */
  mins: number[]
  /** Soft max size % for each pane except last (optional) */
  maxs?: number[]
  /** Drag axis — `x` for side-by-side columns, `y` for stacked rows */
  axis?: 'x' | 'y'
}

function clamp(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, n))
}

function loadBreaks(key: string, defaults: ColumnBreaks): ColumnBreaks {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return [...defaults]
    const parsed = JSON.parse(raw) as unknown
    if (
      !Array.isArray(parsed) ||
      parsed.length !== defaults.length ||
      parsed.some((x) => typeof x !== 'number' || !Number.isFinite(x))
    ) {
      return [...defaults]
    }
    return parsed as number[]
  } catch {
    return [...defaults]
  }
}

function sanitize(
  breaks: ColumnBreaks,
  mins: number[],
  maxs: number[] | undefined,
): ColumnBreaks {
  const paneCount = breaks.length + 1
  const out = [...breaks]
  let left = 0
  for (let i = 0; i < out.length; i++) {
    const minLeft = left + mins[i]!
    const maxForPane = maxs?.[i]
    const roomForRest = mins.slice(i + 1).reduce((a, b) => a + b, 0)
    const maxLeft =
      maxForPane != null
        ? left + maxForPane
        : 100 - roomForRest
    const hardMax = 100 - roomForRest
    out[i] = clamp(out[i]!, minLeft, Math.min(maxLeft, hardMax))
    left = out[i]!
  }
  const lastMin = mins[paneCount - 1] ?? 20
  if (100 - out[out.length - 1]! < lastMin) {
    out[out.length - 1] = 100 - lastMin
  }
  return out
}

/**
 * Draggable pane boundaries as % of container width (`x`) or height (`y`).
 * Sets CSS vars `--pane-0` … on the container style.
 */
export function useResizableColumns({
  storageKey,
  defaults,
  mins,
  maxs,
  axis = 'x',
}: Options) {
  const containerRef = useRef<HTMLElement | null>(null)
  const minsRef = useRef(mins)
  const maxsRef = useRef(maxs)
  const defaultsRef = useRef(defaults)
  const axisRef = useRef(axis)
  minsRef.current = mins
  maxsRef.current = maxs
  defaultsRef.current = defaults
  axisRef.current = axis

  const [breaks, setBreaks] = useState<ColumnBreaks>(() =>
    sanitize(loadBreaks(storageKey, defaults), mins, maxs),
  )
  const breaksRef = useRef(breaks)
  breaksRef.current = breaks

  const [activeHandle, setActiveHandle] = useState<number | null>(null)
  const dragRef = useRef<{
    index: number
    startPos: number
    startBreaks: ColumnBreaks
    size: number
  } | null>(null)

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(breaks))
    } catch {
      /* ignore */
    }
  }, [breaks, storageKey])

  const onPointerMove = useRef((e: PointerEvent | MouseEvent) => {
    const drag = dragRef.current
    if (!drag) return
    const pos = axisRef.current === 'y' ? e.clientY : e.clientX
    const delta = pos - drag.startPos
    const dPct = (delta / drag.size) * 100
    const next = [...drag.startBreaks]
    const i = drag.index
    next[i] = drag.startBreaks[i]! + dPct
    // Keep the following pane’s size when moving an earlier break
    if (i < drag.startBreaks.length - 1) {
      const followingWidth = drag.startBreaks[i + 1]! - drag.startBreaks[i]!
      next[i + 1] = next[i]! + followingWidth
    }
    setBreaks(sanitize(next, minsRef.current, maxsRef.current))
  }).current

  const endDrag = useRef(() => {
    if (!dragRef.current) return
    dragRef.current = null
    setActiveHandle(null)
    document.body.style.removeProperty('cursor')
    document.body.style.removeProperty('user-select')
    document.removeEventListener('pointermove', onPointerMove, true)
    document.removeEventListener('mousemove', onPointerMove as EventListener, true)
    document.removeEventListener('pointerup', endDrag, true)
    document.removeEventListener('mouseup', endDrag, true)
    document.removeEventListener('pointercancel', endDrag, true)
  }).current

  const startResize = useCallback((index: number, clientPos: number) => {
    const el = containerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const size = axisRef.current === 'y' ? rect.height : rect.width
    if (size < 80) return
    if (dragRef.current) return
    dragRef.current = {
      index,
      startPos: clientPos,
      startBreaks: [...breaksRef.current],
      size,
    }
    setActiveHandle(index)
    document.body.style.cursor =
      axisRef.current === 'y' ? 'row-resize' : 'col-resize'
    document.body.style.userSelect = 'none'
    document.addEventListener('pointermove', onPointerMove, true)
    document.addEventListener('mousemove', onPointerMove as EventListener, true)
    document.addEventListener('pointerup', endDrag, true)
    document.addEventListener('mouseup', endDrag, true)
    document.addEventListener('pointercancel', endDrag, true)
  }, [endDrag, onPointerMove])

  useEffect(() => () => endDrag(), [endDrag])

  const panePercents: number[] = []
  let prev = 0
  for (const b of breaks) {
    panePercents.push(b - prev)
    prev = b
  }
  panePercents.push(100 - prev)

  const style = {
    ['--pane-count' as string]: String(panePercents.length),
    ...Object.fromEntries(
      panePercents.map((p, i) => [`--pane-${i}`, `${p.toFixed(3)}%`]),
    ),
    ...Object.fromEntries(
      breaks.map((b, i) => [`--pane-break-${i}`, `${b.toFixed(3)}%`]),
    ),
  } as CSSProperties

  const reset = useCallback(() => {
    setBreaks(
      sanitize(
        [...defaultsRef.current],
        minsRef.current,
        maxsRef.current,
      ),
    )
  }, [])

  return {
    containerRef,
    breaks,
    panePercents,
    style,
    activeHandle,
    isResizing: activeHandle != null,
    startResize,
    reset,
  }
}
