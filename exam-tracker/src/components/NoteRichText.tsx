import { type ReactNode } from 'react'

/**
 * Lightweight study markdown:
 * - `# Heading`
 * - `**bold**`
 * - `==highlight==`
 * - `- ` / `• ` bullets
 */
export function NoteRichText({ text, className }: { text: string; className?: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const nodes: ReactNode[] = []
  let list: string[] = []

  const flushList = () => {
    if (!list.length) return
    nodes.push(
      <ul key={`ul-${nodes.length}`} className="an-rich-ul">
        {list.map((item, i) => (
          <li key={i}>{inline(item)}</li>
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
          {inline(line.slice(2))}
        </h3>,
      )
      continue
    }
    nodes.push(
      <p key={`p-${i}`} className="an-rich-p">
        {inline(line)}
      </p>,
    )
  }
  flushList()

  return <div className={className ?? 'an-rich'}>{nodes}</div>
}

function inline(raw: string): ReactNode[] {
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
      parts.push(
        <mark key={k++} className="an-rich-mark">
          {token.slice(2, -2)}
        </mark>,
      )
    }
    last = m.index + token.length
  }
  if (last < raw.length) parts.push(raw.slice(last))
  return parts.length ? parts : ['']
}

export function NoteBlocksRead({
  blocks,
  className,
}: {
  blocks: import('../utils/videoNotes').VideoNoteBlock[]
  className?: string
}) {
  return (
    <div className={className ?? 'an-blocks-read'}>
      {blocks.map((b) => {
        if (b.type === 'text') {
          if (!b.text.trim()) return null
          return <NoteRichText key={b.id} text={b.text} />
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
