import { useState, type ReactNode } from 'react'
import type { VideoNoteBlock } from '../utils/videoNotes'
import { CollapsibleSection } from './CollapsibleSection'
import { NoteQaCard } from './NoteQaCard'
import { NoteShotInk } from './NoteShotInk'

type ParsedNode =
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'gap' }
  | { kind: 'node'; node: ReactNode }

/**
 * Study markdown renderer with foldable H1/H2 outline sections.
 */
export function NoteRichText({
  text,
  className,
  tape = false,
  collapsible = true,
}: {
  text: string
  className?: string
  tape?: boolean
  /** When false, headings render flat (edit preview). */
  collapsible?: boolean
}) {
  const flat = parseMarkdownBlocks(text, tape)
  const nodes = collapsible ? foldHeadings(flat, tape) : flat.map((n) => renderParsed(n))

  return <div className={className ?? 'an-rich'}>{nodes}</div>
}

function renderParsed(n: ParsedNode, key?: string | number): ReactNode {
  if (n.kind === 'gap') return <div key={key ?? 'gap'} className="an-rich-gap" />
  if (n.kind === 'heading') {
    const Tag = n.level === 1 ? 'h2' : n.level === 2 ? 'h3' : 'h4'
    return (
      <Tag key={key} className={`an-rich-h an-rich-h${n.level}`}>
        {inline(n.text, false)}
      </Tag>
    )
  }
  return <div key={key}>{n.node}</div>
}

function foldHeadings(flat: ParsedNode[], tape: boolean): ReactNode[] {
  const out: ReactNode[] = []
  let i = 0
  let k = 0

  const takeSection = (level: 1 | 2, title: string): ReactNode => {
    const slice: ParsedNode[] = []
    while (i < flat.length) {
      const next = flat[i]!
      if (
        next.kind === 'heading' &&
        (next.level === 1 || next.level === 2) &&
        next.level <= level
      ) {
        break
      }
      slice.push(next)
      i++
    }
    const nested = foldHeadings(slice, tape)
    return (
      <CollapsibleSection
        key={`fold-${k++}`}
        level={level}
        title={inline(title, tape)}
        defaultOpen
        tape={tape}
      >
        {nested.length ? nested : <div className="an-rich-gap" />}
      </CollapsibleSection>
    )
  }

  while (i < flat.length) {
    const cur = flat[i]!
    if (cur.kind === 'heading' && (cur.level === 1 || cur.level === 2)) {
      i++
      out.push(takeSection(cur.level, cur.text))
      continue
    }
    out.push(renderParsed(cur, `p-${k++}`))
    i++
  }
  return out
}

function parseMarkdownBlocks(text: string, tape: boolean): ParsedNode[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const nodes: ParsedNode[] = []
  let i = 0
  let key = 0

  const flushList = (
    items: Array<{ ordered: boolean; text: string }>,
  ) => {
    if (!items.length) return
    const ordered = items[0]!.ordered
    const Tag = ordered ? 'ol' : 'ul'
    nodes.push({
      kind: 'node',
      node: (
        <Tag key={`list-${key++}`} className={ordered ? 'an-rich-ol' : 'an-rich-ul'}>
          {items.map((item, idx) => (
            <li key={idx}>{inline(item.text, tape)}</li>
          ))}
        </Tag>
      ),
    })
  }

  while (i < lines.length) {
    const line = lines[i]!
    const trimmed = line.trim()

    if (trimmed.startsWith('|') && trimmed.includes('|')) {
      const block: string[] = []
      while (i < lines.length && lines[i]!.trim().includes('|')) {
        block.push(lines[i]!.trim())
        i++
      }
      const table = parseGfmTable(block)
      if (table) {
        nodes.push({
          kind: 'node',
          node: (
            <div key={`tbl-${key++}`} className="an-rich-table-wrap">
              <table className="an-rich-table">
                <thead>
                  <tr>
                    {table.header.map((c, ci) => (
                      <th key={ci}>{inline(c, tape)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.rows.map((row, ri) => (
                    <tr key={ri}>
                      {row.map((c, ci) => (
                        <td key={ci}>{inline(c, tape)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ),
        })
      }
      continue
    }

    const bullet = trimmed.match(/^[-*•]\s+(.*)$/)
    const numbered = trimmed.match(/^(\d+)\.\s+(.*)$/)
    if (bullet || numbered) {
      const items: Array<{ ordered: boolean; text: string }> = []
      const ordered = Boolean(numbered)
      while (i < lines.length) {
        const t = lines[i]!.trim()
        const b = t.match(/^[-*•]\s+(.*)$/)
        const n = t.match(/^\d+\.\s+(.*)$/)
        if (ordered && n) {
          items.push({ ordered: true, text: n[1]! })
          i++
        } else if (!ordered && b) {
          items.push({ ordered: false, text: b[1]! })
          i++
        } else break
      }
      flushList(items)
      continue
    }

    if (/^\s*$/.test(line)) {
      nodes.push({ kind: 'gap' })
      i++
      continue
    }

    const h = trimmed.match(/^(#{1,3})\s+(.*)$/)
    if (h) {
      const level = Math.min(3, h[1]!.length) as 1 | 2 | 3
      nodes.push({ kind: 'heading', level, text: h[2]! })
      i++
      continue
    }

    nodes.push({
      kind: 'node',
      node: (
        <p key={`p-${key++}`} className="an-rich-p">
          {inline(trimmed, tape)}
        </p>
      ),
    })
    i++
  }

  return nodes
}

function parseGfmTable(lines: string[]): {
  header: string[]
  rows: string[][]
} | null {
  if (lines.length < 2) return null
  const split = (l: string) =>
    l
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim())
  const header = split(lines[0]!)
  const sep = lines[1]!
  if (!/^\|?[\s-:|]+$/.test(sep)) {
    if (header.length < 2) return null
    return { header, rows: lines.slice(1).map(split) }
  }
  return { header, rows: lines.slice(2).map(split) }
}

function TapeMark({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  return (
    <button
      type="button"
      className={`an-rich-tape${open ? ' open' : ''}`}
      onClick={() => setOpen((v) => !v)}
      title={open ? 'Hide again' : 'Tap to reveal'}
      aria-pressed={open}
    >
      {open ? text : '····'}
    </button>
  )
}

function inline(raw: string, tape: boolean): ReactNode[] {
  const parts: ReactNode[] = []
  const re =
    /(<span\s+class="an-fs-(s|m|l|xl)">[\s\S]*?<\/span>|<u>[\s\S]*?<\/u>|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|\*\*[^*]+\*\*|\*[^*]+\*|==[^=]+==)/g
  let last = 0
  let m: RegExpExecArray | null
  let k = 0
  while ((m = re.exec(raw))) {
    if (m.index > last) parts.push(raw.slice(last, m.index))
    const token = m[0]
    const span = token.match(
      /^<span\s+class="an-fs-(s|m|l|xl)">([\s\S]*?)<\/span>$/,
    )
    const under = token.match(/^<u>([\s\S]*?)<\/u>$/)
    const link = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/)
    if (span) {
      parts.push(
        <span key={k++} className={`an-fs-${span[1]}`}>
          {inline(span[2]!, tape)}
        </span>,
      )
    } else if (under) {
      parts.push(<u key={k++}>{inline(under[1]!, tape)}</u>)
    } else if (link) {
      parts.push(
        <a
          key={k++}
          href={link[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="an-rich-link"
        >
          {link[1]}
        </a>,
      )
    } else if (token.startsWith('**')) {
      parts.push(<strong key={k++}>{token.slice(2, -2)}</strong>)
    } else if (token.startsWith('==')) {
      const inner = token.slice(2, -2)
      if (tape) parts.push(<TapeMark key={k++} text={inner} />)
      else
        parts.push(
          <mark key={k++} className="an-rich-mark">
            {inner}
          </mark>,
        )
    } else {
      parts.push(<em key={k++}>{token.slice(1, -1)}</em>)
    }
    last = m.index + token.length
  }
  if (last < raw.length) parts.push(raw.slice(last))
  return parts.length ? parts : ['']
}

export function NoteBlocksRead({
  blocks,
  className,
  tape = false,
}: {
  blocks: VideoNoteBlock[]
  className?: string
  tape?: boolean
}) {
  let qaIndex = 0
  return (
    <div className={className ?? 'an-blocks-read'}>
      {blocks.map((b) => {
        if (b.type === 'text') {
          if (!b.text.trim()) return null
          return (
            <NoteRichText key={b.id} text={b.text} tape={tape} collapsible />
          )
        }
        if (b.type === 'qa') {
          qaIndex += 1
          return (
            <NoteQaCard
              key={b.id}
              index={qaIndex}
              qa={b.qa}
              readOnly
            />
          )
        }
        if (b.collapsed) {
          return (
            <figure key={b.id} className="an-block-fig is-collapsed">
              <div className="an-pad-shot-peek an-pad-shot-peek--static">
                <img src={b.image.dataUrl} alt="" draggable={false} />
                <span className="an-pad-shot-peek-label">
                  {b.image.caption?.trim() || 'Screenshot'}
                </span>
              </div>
            </figure>
          )
        }
        return (
          <figure key={b.id} className="an-block-fig">
            <NoteShotInk
              image={b.image}
              readOnly
              onChange={() => {
                /* read-only */
              }}
            />
          </figure>
        )
      })}
    </div>
  )
}
