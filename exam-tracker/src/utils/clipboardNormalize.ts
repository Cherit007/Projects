/**
 * Normalize clipboard paste (Apple Notes / Docs / Sheets / plain)
 * into study markdown: headings, lists, GFM tables, bold.
 */

import { autoFormatMarkdown, plainTextToMarkdownTable } from './autoFormat'

export type NormalizeResult = {
  markdown: string
  source: 'html' | 'rtf' | 'plain' | 'none'
}

/** Returns true when clipboard has image files (pad should keep image path). */
export function clipboardHasImages(data: DataTransfer | null): boolean {
  if (!data) return false
  for (const item of Array.from(data.items || [])) {
    if (item.type.startsWith('image/')) return true
  }
  return false
}

export function normalizeClipboard(data: DataTransfer | null): NormalizeResult {
  if (!data) return { markdown: '', source: 'none' }

  const html = data.getData('text/html')?.trim() || ''
  const rtf = data.getData('text/rtf')?.trim() || ''
  const plain = data.getData('text/plain') ?? ''

  if (html && looksLikeSemanticHtml(html)) {
    const md = htmlToMarkdown(html)
    if (md.trim()) return { markdown: cleanupMd(md), source: 'html' }
  }

  if (rtf.startsWith('{\\rtf')) {
    const md = rtfToMarkdown(rtf)
    if (md.trim()) {
      return {
        markdown: cleanupMd(autoFormatMarkdown(md)),
        source: 'rtf',
      }
    }
  }

  if (plain) {
    const table = plainTextToMarkdownTable(plain)
    const base = table ?? plain
    return {
      markdown: cleanupMd(autoFormatMarkdown(base)),
      source: 'plain',
    }
  }

  return { markdown: '', source: 'none' }
}

function looksLikeSemanticHtml(html: string): boolean {
  return /<(table|tr|td|th|ul|ol|li|h[1-6]|p|div|br)\b/i.test(html)
}

function cleanupMd(s: string): string {
  return s
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    // Drop empty / whitespace-only emphasis left by Apple Notes paste
    .replace(/\*\*\s*\*\*/g, '')
    .replace(/==\s*==/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function decodeHtml(s: string): string {
  return s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/<br\s*\/?>/gi, '\n')
}

function stripTags(s: string): string {
  return decodeHtml(s.replace(/<[^>]+>/g, ''))
}

function cellText(el: Element): string {
  return stripTags(el.innerHTML)
    .replace(/\s+/g, ' ')
    .replace(/\|/g, '\\|')
    .trim()
}

/** Convert a subset of semantic HTML → markdown. */
export function htmlToMarkdown(html: string): string {
  const doc = new DOMParser().parseFromString(
    `<div id="root">${html}</div>`,
    'text/html',
  )
  const root = doc.getElementById('root')
  if (!root) return stripTags(html)

  // Drop noise / style
  root.querySelectorAll('script, style, meta, link').forEach((n) => n.remove())

  const out: string[] = []

  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = (node.textContent || '').replace(/\s+/g, ' ')
      if (t.trim()) out.push(t)
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const el = node as HTMLElement
    const tag = el.tagName.toLowerCase()

    if (tag === 'table') {
      out.push('\n' + tableToGfm(el) + '\n')
      return
    }
    if (/^h[1-6]$/.test(tag)) {
      const level = Math.min(3, Number(tag[1]) || 1)
      const hashes = '#'.repeat(level)
      out.push(`\n${hashes} ${inlineHtmlToMarkdown(el)}\n`)
      return
    }
    if (tag === 'ul' || tag === 'ol') {
      const ordered = tag === 'ol'
      let i = 1
      for (const li of Array.from(el.children)) {
        if (li.tagName.toLowerCase() !== 'li') continue
        const prefix = ordered ? `${i}. ` : '- '
        out.push(`\n${prefix}${inlineHtmlToMarkdown(li as HTMLElement)}`)
        i++
      }
      out.push('\n')
      return
    }
    if (tag === 'p' || tag === 'div') {
      // Skip empty wrappers
      const text = cellText(el)
      if (!text) {
        for (const c of Array.from(el.childNodes)) walk(c)
        return
      }
      // Infer heading from large font
      const fs = el.style.fontSize || ''
      const fw = el.style.fontWeight || ''
      const big =
        /^(2[4-9]|[3-9]\d)/.test(fs) ||
        fw === 'bold' ||
        Number(fw) >= 700
      if (big && text.length <= 80 && !text.includes('\n')) {
        out.push(`\n# ${text}\n`)
      } else {
        // Keep inline markers — WYSIWYG editor renders them visually
        out.push('\n' + inlineHtmlToMarkdown(el) + '\n')
      }
      return
    }
    if (tag === 'br') {
      out.push('\n')
      return
    }
    if (tag === 'strong' || tag === 'b') {
      const t = cellText(el)
      if (t) out.push(`**${t}**`)
      return
    }
    if (tag === 'em' || tag === 'i') {
      const t = cellText(el)
      if (t) out.push(`*${t}*`)
      return
    }
    if (tag === 'li') {
      out.push(`\n- ${cellText(el)}`)
      return
    }
    for (const c of Array.from(el.childNodes)) walk(c)
  }

  for (const c of Array.from(root.childNodes)) walk(c)
  return out.join('').replace(/[ \t]+\n/g, '\n')
}

/** Flatten inline HTML to markdown (bold / italic / cloze). */
function inlineHtmlToMarkdown(el: HTMLElement): string {
  let s = ''
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      s += (node.textContent || '').replace(/\s+/g, ' ')
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const e = node as HTMLElement
    const tag = e.tagName.toLowerCase()
    if (tag === 'br') {
      s += '\n'
      return
    }
    if (tag === 'strong' || tag === 'b') {
      const inner = cellText(e)
      if (inner) s += `**${inner}**`
      return
    }
    if (tag === 'em' || tag === 'i') {
      const inner = cellText(e)
      if (inner) s += `*${inner}*`
      return
    }
    // mark → cloze syntax
    if (tag === 'mark') {
      const inner = cellText(e)
      if (inner) s += `==${inner}==`
      return
    }
    for (const c of Array.from(e.childNodes)) walk(c)
  }
  for (const c of Array.from(el.childNodes)) walk(c)
  return s.trim()
}

function tableToGfm(table: HTMLElement): string {
  const rows: string[][] = []
  for (const tr of Array.from(table.querySelectorAll('tr'))) {
    const cells = Array.from(tr.querySelectorAll('th,td')).map((c) =>
      cellText(c),
    )
    if (cells.length) rows.push(cells)
  }
  if (!rows.length) return ''
  const width = Math.max(...rows.map((r) => r.length))
  const pad = (r: string[]) => {
    const x = [...r]
    while (x.length < width) x.push('')
    return x
  }
  const normalized = rows.map(pad)
  const header = normalized[0]
  const body = normalized.slice(1)
  const sep = header.map(() => '---')
  const line = (r: string[]) => `| ${r.join(' | ')} |`
  return [line(header), line(sep), ...body.map(line)].join('\n')
}

/**
 * Lightweight RTF → text/markdown for Apple Notes paste.
 * Handles paragraphs, bold, and basic unicode escapes — not full RTF.
 */
export function rtfToMarkdown(rtf: string): string {
  let s = rtf
  // Drop font/color tables
  s = s.replace(/\{\\fonttbl[\s\S]*?\}(?=\{|\\pard|\\plain|$)/g, '')
  s = s.replace(/\{\\colortbl[\s\S]*?\}/g, '')
  s = s.replace(/\{\\\*\\expandedcolortbl[\s\S]*?\}/g, '')

  // Hyperlink field → keep visible text roughly
  s = s.replace(
    /\{\\field\{\\\*\\fldinst\{HYPERLINK\s+"([^"]+)"\}?\}\{?\s*\\fldrslt\s*([^{}]*)\}?\}/gi,
    '$2',
  )

  // Unicode escapes \'hh and \uN?
  s = s.replace(/\\'([0-9a-fA-F]{2})/g, (_, h) =>
    String.fromCharCode(parseInt(h, 16)),
  )
  s = s.replace(/\\u(-?\d+)\??/g, (_, n) => {
    const code = Number(n)
    return code < 0 ? '' : String.fromCharCode(code)
  })

  // Bold on/off — keep text only (no ** markers in the pad editor)
  s = s.replace(/\\b0\b/g, '')
  s = s.replace(/\\b\b/g, '')

  // Paragraphs / line breaks
  s = s.replace(/\\par\b/g, '\n')
  s = s.replace(/\\line\b/g, '\n')
  s = s.replace(/\\tab\b/g, '\t')

  // Strip remaining control words
  s = s.replace(/\\[a-z]+\d* ?/gi, '')
  s = s.replace(/[{}]/g, '')
  s = s.replace(/\\\\/g, '\\')

  return s
    .split('\n')
    .map((l) => l.trimEnd())
    .join('\n')
    .trim()
}
