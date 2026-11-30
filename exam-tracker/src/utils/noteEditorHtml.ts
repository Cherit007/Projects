/**
 * Convert study markdown ↔ HTML for the WYSIWYG notes editor.
 * Storage stays markdown; the editor never shows ** / # markers.
 */

export type FontSizeStep = 's' | 'm' | 'l' | 'xl'

const FONT_STEPS: FontSizeStep[] = ['s', 'm', 'l', 'xl']

/** Markdown → HTML shown inside contentEditable. */
export function markdownToEditorHtml(raw: string): string {
  const text = raw.replace(/\r\n/g, '\n')
  if (!text.trim()) return ''

  const lines = text.split('\n')
  const out: string[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      out.push('<div><br></div>')
      i++
      continue
    }

    // GFM table block
    if (trimmed.startsWith('|') && trimmed.includes('|')) {
      const block: string[] = []
      while (i < lines.length && lines[i].trim().includes('|')) {
        block.push(lines[i].trim())
        i++
      }
      out.push(tableHtml(block))
      continue
    }

    const bullet = trimmed.match(/^[-*•]\s+(.*)$/)
    if (bullet) {
      out.push('<ul>')
      while (i < lines.length) {
        const t = lines[i].trim()
        const b = t.match(/^[-*•]\s+(.*)$/)
        if (!b) break
        out.push(`<li>${inlineMdToHtml(b[1])}</li>`)
        i++
      }
      out.push('</ul>')
      continue
    }

    const numbered = trimmed.match(/^\d+\.\s+(.*)$/)
    if (numbered) {
      out.push('<ol>')
      while (i < lines.length) {
        const t = lines[i].trim()
        const n = t.match(/^\d+\.\s+(.*)$/)
        if (!n) break
        out.push(`<li>${inlineMdToHtml(n[1])}</li>`)
        i++
      }
      out.push('</ol>')
      continue
    }

    const h = trimmed.match(/^(#{1,3})\s+(.*)$/)
    if (h) {
      const level = h[1].length
      const tag = level === 1 ? 'h2' : level === 2 ? 'h3' : 'h4'
      out.push(`<${tag}>${inlineMdToHtml(h[2])}</${tag}>`)
      i++
      continue
    }

    out.push(`<div>${inlineMdToHtml(trimmed)}</div>`)
    i++
  }

  return out.join('')
}

function inlineMdToHtml(s: string): string {
  // Protect font-size spans so they survive escaping
  const slots: string[] = []
  const protected_ = s.replace(
    /<span\s+class="an-fs-(s|m|l|xl)">(.*?)<\/span>/gi,
    (_m, step: string, inner: string) => {
      const i = slots.length
      slots.push(
        `<span class="an-fs-${step}">${escapeText(inner)}</span>`,
      )
      return `\u0000FS${i}\u0000`
    },
  )

  let html = escapeText(protected_)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/==([^=]+)==/g, '<mark class="an-ed-mark">$1</mark>')

  html = html.replace(/\u0000FS(\d+)\u0000/g, (_m, i) => slots[Number(i)] ?? '')
  return html
}

function escapeText(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function tableHtml(lines: string[]): string {
  if (lines.length < 1) return ''
  const split = (l: string) =>
    l
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim())
  const header = split(lines[0])
  let bodyStart = 1
  if (lines[1] && /^\|?[\s-:|]+$/.test(lines[1])) bodyStart = 2
  const rows = lines.slice(bodyStart).map(split)
  const th = header.map((c) => `<th>${inlineMdToHtml(c)}</th>`).join('')
  const trs = rows
    .map(
      (r) =>
        `<tr>${r.map((c) => `<td>${inlineMdToHtml(c)}</td>`).join('')}</tr>`,
    )
    .join('')
  return `<table><thead><tr>${th}</tr></thead><tbody>${trs}</tbody></table>`
}

/**
 * contentEditable root → study markdown.
 * Dedicated walker — paste htmlToMarkdown loses lists nested in <div>.
 */
export function editorHtmlToMarkdown(root: HTMLElement): string {
  const clone = root.cloneNode(true) as HTMLElement
  // Normalize browser quirks before walk
  clone.querySelectorAll('font').forEach((f) => {
    const size = f.getAttribute('size')
    const step = fontTagToStep(size)
    const span = document.createElement('span')
    if (step && step !== 'm') span.className = `an-fs-${step}`
    while (f.firstChild) span.appendChild(f.firstChild)
    f.replaceWith(span)
  })

  const parts: string[] = []
  walkBlocks(clone, parts)
  return parts
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+\n/g, '\n')
    .trim()
}

function walkBlocks(parent: HTMLElement, parts: string[]) {
  for (const node of Array.from(parent.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = (node.textContent || '').replace(/\u00a0/g, ' ')
      if (t.trim()) parts.push(t)
      continue
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue
    const el = node as HTMLElement
    const tag = el.tagName.toLowerCase()

    if (tag === 'br') {
      parts.push('\n')
      continue
    }

    if (tag === 'ul' || tag === 'ol') {
      emitList(el, tag === 'ol', parts)
      continue
    }

    if (/^h[1-6]$/.test(tag)) {
      const level = Math.min(3, Number(tag[1]) || 1)
      parts.push(`\n${'#'.repeat(level)} ${inlineToMd(el)}\n`)
      continue
    }

    if (tag === 'table') {
      parts.push('\n' + tableElToGfm(el) + '\n')
      continue
    }

    if (tag === 'li') {
      parts.push(`\n- ${inlineToMd(el)}`)
      continue
    }

    // div / p / span wrappers — may contain nested lists (Chrome CE quirk)
    if (tag === 'div' || tag === 'p' || tag === 'blockquote') {
      const nestedList = Array.from(el.children).find((c) =>
        /^(UL|OL)$/.test(c.tagName),
      )
      if (nestedList && el.children.length === 1) {
        emitList(
          nestedList as HTMLElement,
          nestedList.tagName === 'OL',
          parts,
        )
        continue
      }
      if (nestedList) {
        // Mixed: text + list inside one div
        for (const child of Array.from(el.childNodes)) {
          if (child.nodeType === Node.ELEMENT_NODE) {
            const c = child as HTMLElement
            if (c.tagName === 'UL' || c.tagName === 'OL') {
              emitList(c, c.tagName === 'OL', parts)
              continue
            }
            if (c.tagName === 'BR') {
              parts.push('\n')
              continue
            }
          }
          const piece = nodeToInlineMd(child)
          if (piece.trim()) parts.push(`\n${piece}\n`)
        }
        continue
      }
      const line = inlineToMd(el)
      if (!line) {
        // Empty div / spacer
        if (el.querySelector('br') || !el.textContent?.trim()) {
          parts.push('\n')
        }
        continue
      }
      parts.push(`\n${line}\n`)
      continue
    }

    // Inline-ish leftovers at top level
    if (
      tag === 'strong' ||
      tag === 'b' ||
      tag === 'em' ||
      tag === 'i' ||
      tag === 'mark' ||
      tag === 'span'
    ) {
      const line = inlineToMd(el)
      if (line) parts.push(`\n${line}\n`)
      continue
    }

    walkBlocks(el, parts)
  }
}

function emitList(list: HTMLElement, ordered: boolean, parts: string[]) {
  let i = 1
  for (const child of Array.from(list.children)) {
    if (child.tagName.toLowerCase() !== 'li') continue
    const li = child as HTMLElement
    // Nested lists inside li
    const sub = Array.from(li.children).filter((c) =>
      /^(UL|OL)$/.test(c.tagName),
    )
    const prefix = ordered ? `${i}. ` : '- '
    // Clone without nested lists for the line text
    const copy = li.cloneNode(true) as HTMLElement
    copy.querySelectorAll('ul, ol').forEach((n) => n.remove())
    parts.push(`\n${prefix}${inlineToMd(copy)}`)
    for (const s of sub) {
      emitList(s as HTMLElement, s.tagName === 'OL', parts)
    }
    i++
  }
  parts.push('\n')
}

function inlineToMd(el: HTMLElement): string {
  let s = ''
  for (const node of Array.from(el.childNodes)) {
    s += nodeToInlineMd(node)
  }
  return s.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').trim()
}

function nodeToInlineMd(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent || '').replace(/\s+/g, ' ')
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return ''
  const el = node as HTMLElement
  const tag = el.tagName.toLowerCase()
  if (tag === 'br') return '\n'
  if (tag === 'strong' || tag === 'b') {
    const inner = inlineToMd(el)
    return inner ? `**${inner}**` : ''
  }
  if (tag === 'em' || tag === 'i') {
    const inner = inlineToMd(el)
    return inner ? `*${inner}*` : ''
  }
  if (tag === 'mark') {
    const inner = inlineToMd(el)
    return inner ? `==${inner}==` : ''
  }
  if (tag === 'span') {
    const fs = fontStepFromEl(el)
    const inner = inlineToMd(el)
    if (!inner) return ''
    if (fs && fs !== 'm') return `<span class="an-fs-${fs}">${inner}</span>`
    return inner
  }
  if (tag === 'font') {
    const step = fontTagToStep(el.getAttribute('size'))
    const inner = inlineToMd(el)
    if (!inner) return ''
    if (step && step !== 'm') return `<span class="an-fs-${step}">${inner}</span>`
    return inner
  }
  if (tag === 'ul' || tag === 'ol') return '' // handled at block level
  return inlineToMd(el)
}

function tableElToGfm(table: HTMLElement): string {
  const rows: string[][] = []
  for (const tr of Array.from(table.querySelectorAll('tr'))) {
    const cells = Array.from(tr.querySelectorAll('th,td')).map((c) =>
      inlineToMd(c as HTMLElement).replace(/\|/g, '\\|'),
    )
    if (cells.length) rows.push(cells)
  }
  if (!rows.length) return ''
  const width = Math.max(...rows.map((r) => r.length))
  const norm = rows.map((r) => {
    const x = [...r]
    while (x.length < width) x.push('')
    return x
  })
  const head = norm[0]
  const sep = head.map(() => '---')
  const body = norm.slice(1)
  const line = (cells: string[]) => `| ${cells.join(' | ')} |`
  return [line(head), line(sep), ...body.map(line)].join('\n')
}

function fontTagToStep(size: string | null): FontSizeStep | null {
  const n = Number(size)
  if (!n) return null
  if (n <= 2) return 's'
  if (n === 3) return 'm'
  if (n === 4) return 'l'
  return 'xl'
}

function fontStepFromEl(el: HTMLElement): FontSizeStep | null {
  const m = /an-fs-(s|m|l|xl)/.exec(el.className)
  if (m) return m[1] as FontSizeStep
  const fs = el.style.fontSize
  if (!fs) return null
  const px = parseFloat(fs)
  if (fs.endsWith('px') && px > 0) {
    if (px <= 13) return 's'
    if (px <= 17) return 'm'
    if (px <= 22) return 'l'
    return 'xl'
  }
  if (fs.endsWith('em')) {
    const em = parseFloat(fs)
    if (em <= 0.9) return 's'
    if (em <= 1.1) return 'm'
    if (em <= 1.35) return 'l'
    return 'xl'
  }
  return null
}

export type EditorFormatCmd =
  | 'bold'
  | 'italic'
  | 'heading'
  | 'bullet'
  | 'cloze'
  | 'timestamp'
  | 'fontLarger'
  | 'fontSmaller'

/** Apply a format command to the current selection inside a contentEditable. */
export function applyEditorFormat(
  root: HTMLElement,
  cmd: EditorFormatCmd,
  arg?: string,
): void {
  root.focus()
  if (cmd === 'bold') {
    document.execCommand('bold')
    return
  }
  if (cmd === 'italic') {
    document.execCommand('italic')
    return
  }
  if (cmd === 'heading') {
    document.execCommand('formatBlock', false, 'h2')
    return
  }
  if (cmd === 'bullet') {
    document.execCommand('insertUnorderedList')
    return
  }
  if (cmd === 'cloze') {
    wrapSelectionWithMark(root)
    return
  }
  if (cmd === 'fontLarger') {
    bumpSelectionFont(root, 1)
    return
  }
  if (cmd === 'fontSmaller') {
    bumpSelectionFont(root, -1)
    return
  }
  if (cmd === 'timestamp' && arg) {
    document.execCommand('insertText', false, `▶ ${arg} `)
  }
}

/** Grow/shrink font size of the current selection only. */
function bumpSelectionFont(root: HTMLElement, dir: 1 | -1) {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return
  const range = sel.getRangeAt(0)
  if (!root.contains(range.commonAncestorContainer)) return

  // If caret only, expand to word or insert sized space for next typing
  if (range.collapsed) {
    // Apply to parent sized span if present
    const node = range.startContainer
    const el =
      node.nodeType === Node.ELEMENT_NODE
        ? (node as HTMLElement)
        : node.parentElement
    const span = el?.closest?.('span.an-fs-s, span.an-fs-m, span.an-fs-l, span.an-fs-xl') as
      | HTMLElement
      | null
    if (span && root.contains(span)) {
      const cur = fontStepFromEl(span) ?? 'm'
      const next = stepBy(cur, dir)
      if (next === 'm') {
        // Unwrap default size
        const parent = span.parentNode
        while (span.firstChild) parent?.insertBefore(span.firstChild, span)
        span.remove()
      } else {
        span.className = `an-fs-${next}`
      }
      return
    }
    // No selection — wrap next typed chars via sized span with ZWSP
    const wrap = document.createElement('span')
    wrap.className = `an-fs-${stepBy('m', dir)}`
    wrap.appendChild(document.createTextNode('\u200b'))
    range.insertNode(wrap)
    sel.removeAllRanges()
    const r = document.createRange()
    r.selectNodeContents(wrap)
    r.collapse(false)
    sel.addRange(r)
    return
  }

  // Existing selection: wrap or bump
  const existing = range.commonAncestorContainer
  const existingEl =
    existing.nodeType === Node.ELEMENT_NODE
      ? (existing as HTMLElement)
      : existing.parentElement
  const onlySpan =
    existingEl?.classList.contains('an-fs-s') ||
    existingEl?.classList.contains('an-fs-m') ||
    existingEl?.classList.contains('an-fs-l') ||
    existingEl?.classList.contains('an-fs-xl')
      ? existingEl
      : null

  if (onlySpan && sel.toString() === (onlySpan.textContent || '')) {
    const cur = fontStepFromEl(onlySpan) ?? 'm'
    const next = stepBy(cur, dir)
    if (next === 'm') {
      const parent = onlySpan.parentNode
      while (onlySpan.firstChild) parent?.insertBefore(onlySpan.firstChild, onlySpan)
      onlySpan.remove()
    } else {
      onlySpan.className = `an-fs-${next}`
    }
    return
  }

  try {
    const cur = 'm'
    const next = stepBy(cur, dir)
    const span = document.createElement('span')
    span.className = `an-fs-${next}`
    range.surroundContents(span)
  } catch {
    const text = sel.toString()
    const next = stepBy('m', dir)
    document.execCommand(
      'insertHTML',
      false,
      `<span class="an-fs-${next}">${escapeText(text)}</span>`,
    )
  }
}

function stepBy(cur: FontSizeStep, dir: 1 | -1): FontSizeStep {
  const i = FONT_STEPS.indexOf(cur)
  const j = Math.max(0, Math.min(FONT_STEPS.length - 1, i + dir))
  return FONT_STEPS[j]!
}

function wrapSelectionWithMark(root: HTMLElement) {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return
  const range = sel.getRangeAt(0)
  if (!root.contains(range.commonAncestorContainer)) return
  if (range.collapsed) {
    const mark = document.createElement('mark')
    mark.className = 'an-ed-mark'
    mark.appendChild(document.createTextNode('\u00a0'))
    range.insertNode(mark)
    sel.removeAllRanges()
    const r = document.createRange()
    r.selectNodeContents(mark)
    sel.addRange(r)
    return
  }
  try {
    const mark = document.createElement('mark')
    mark.className = 'an-ed-mark'
    range.surroundContents(mark)
  } catch {
    document.execCommand(
      'insertHTML',
      false,
      `<mark class="an-ed-mark">${escapeText(sel.toString())}</mark>`,
    )
  }
}

/** Plain text + caret index inside a contentEditable (for slash menu). */
export function editablePlainCaret(
  root: HTMLElement,
): { text: string; caret: number } | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return null
  const range = sel.getRangeAt(0)
  if (!root.contains(range.commonAncestorContainer)) return null
  const pre = range.cloneRange()
  pre.selectNodeContents(root)
  pre.setEnd(range.startContainer, range.startOffset)
  const before = pre.toString().replace(/\u00a0/g, ' ')
  const text = (root.innerText || '').replace(/\u00a0/g, ' ')
  return { text, caret: before.length }
}

/** Select a plain-text range inside contentEditable (slash delete). */
export function selectPlainRange(
  root: HTMLElement,
  from: number,
  to: number,
): boolean {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let pos = 0
  let startNode: Text | null = null
  let startOffset = 0
  let endNode: Text | null = null
  let endOffset = 0
  let node: Text | null
  while ((node = walker.nextNode() as Text | null)) {
    const len = node.data.length
    if (!startNode && pos + len >= from) {
      startNode = node
      startOffset = from - pos
    }
    if (pos + len >= to) {
      endNode = node
      endOffset = to - pos
      break
    }
    pos += len
  }
  if (!startNode || !endNode) return false
  const range = document.createRange()
  range.setStart(startNode, Math.max(0, startOffset))
  range.setEnd(endNode, Math.max(0, endOffset))
  const sel = window.getSelection()
  if (!sel) return false
  sel.removeAllRanges()
  sel.addRange(range)
  return true
}

/** Selected plain text inside root, or empty. */
export function selectedPlainIn(root: HTMLElement): string {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return ''
  const range = sel.getRangeAt(0)
  if (!root.contains(range.commonAncestorContainer)) return ''
  return sel.toString().trim()
}

/** Place caret at end of contentEditable. */
export function placeCaretEnd(root: HTMLElement): void {
  root.focus()
  const range = document.createRange()
  range.selectNodeContents(root)
  range.collapse(false)
  const sel = window.getSelection()
  if (!sel) return
  sel.removeAllRanges()
  sel.addRange(range)
}
