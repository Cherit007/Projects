/**
 * Convert study markdown ↔ HTML for the WYSIWYG notes editor.
 * Storage stays markdown; the editor never shows ** / # markers.
 */

import { htmlToMarkdown } from './clipboardNormalize'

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
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/==([^=]+)==/g, '<mark class="an-ed-mark">$1</mark>')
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

/** contentEditable root → study markdown. */
export function editorHtmlToMarkdown(root: HTMLElement): string {
  // Normalize marks before shared HTML→MD path
  const clone = root.cloneNode(true) as HTMLElement
  clone.querySelectorAll('mark').forEach((m) => {
    const text = m.textContent || ''
    m.replaceWith(document.createTextNode(`==${text}==`))
  })
  // Headings without # in htmlToMarkdown use h1-h6 → # 
  return htmlToMarkdown(clone.innerHTML)
}

export type EditorFormatCmd =
  | 'bold'
  | 'italic'
  | 'heading'
  | 'bullet'
  | 'cloze'
  | 'timestamp'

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
  if (cmd === 'timestamp' && arg) {
    document.execCommand('insertText', false, `▶ ${arg} `)
  }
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
    // Partial element selection — fallback insert
    document.execCommand(
      'insertHTML',
      false,
      `<mark class="an-ed-mark">${escapeHtml(sel.toString())}</mark>`,
    )
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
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
