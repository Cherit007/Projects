import { useState, type ReactNode } from 'react'
import type { VideoNoteBlock } from '../utils/videoNotes'

/**
 * Lightweight study markdown:
 * - `# Heading`
 * - `**bold**`
 * - `==highlight==` (tape cover/reveal when tape=true)
 * - `- ` / `• ` bullets
 */
export function NoteRichText({
  text,
  className,
  tape = false,
}: {
  text: string
  className?: string
  /** Cover ==highlights== until tapped (Goodnotes-style tape) */
  tape?: boolean
}) {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const nodes: ReactNode[] = []
  let list: string[] = []

  const flushList = () => {
    if (!list.length) return
    nodes.push(
      <ul key={`ul-${nodes.length}`} className="an-rich-ul">
        {list.map((item, i) => (
          <li key={i}>{inline(item, tape)}</li>
        ))}
      </ul>,
    )
    list = []
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const bullet = line.match(/^\s*[-•]\s+(.*)$/)
    if (bullet) {
      list.push(bullet[1])
      continue
    }
    flushList()
    if (/^\s*$/.test(line)) {
      nodes.push(<div key={`br-${i}`} className="an-rich-gap" />)
      continue
    }
    if (line.startsWith('# ')) {
      nodes.push(
        <h3 key={`h-${i}`} className="an-rich-h">
          {inline(line.slice(2), tape)}
        </h3>,
      )
      continue
    }
    nodes.push(
      <p key={`p-${i}`} className="an-rich-p">
        {inline(line, tape)}
      </p>,
    )
  }
  flushList()

  return <div className={className ?? 'an-rich'}>{nodes}</div>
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
  const re = /(\*\*[^*]+\*\*|==[^=]+==)/g
  let last = 0
  let m: RegExpExecArray | null
  let k = 0
  while ((m = re.exec(raw))) {
    if (m.index > last) parts.push(raw.slice(last, m.index))
    const token = m[0]
    if (token.startsWith('**')) {
      parts.push(<strong key={k++}>{token.slice(2, -2)}</strong>)
    } else {
      const inner = token.slice(2, -2)
      if (tape) {
        parts.push(<TapeMark key={k++} text={inner} />)
      } else {
        parts.push(
          <mark key={k++} className="an-rich-mark">
            {inner}
          </mark>,
        )
      }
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
  return (
    <div className={className ?? 'an-blocks-read'}>
      {blocks.map((b) => {
        if (b.type === 'text') {
          if (!b.text.trim()) return null
          return <NoteRichText key={b.id} text={b.text} tape={tape} />
        }
        return (
          <figure key={b.id} className="an-block-fig">
            <a href={b.image.dataUrl} target="_blank" rel="noopener noreferrer">
              <img src={b.image.dataUrl} alt="" />
            </a>
          </figure>
        )
      })}
    </div>
  )
}
