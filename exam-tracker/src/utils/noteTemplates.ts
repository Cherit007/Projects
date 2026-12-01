import type { NoteKind } from './videoNotes'

export type NoteTemplate = {
  kind: NoteKind
  label: string
  blurb: string
  /** Markdown seeded into a new note (first line becomes title). */
  body: string
}

export const NOTE_TEMPLATES: NoteTemplate[] = [
  {
    kind: 'blank',
    label: 'Blank note',
    blurb: 'Empty paper — start anywhere',
    body: '',
  },
  {
    kind: 'concept',
    label: 'Concept note',
    blurb: 'Definition, explanation, examples',
    body: `# Concept title

## Definition


## Explanation


## How it works


## Examples
> [!example]


## Important points
> [!important]


## Related concepts
- 
`,
  },
  {
    kind: 'formula',
    label: 'Formula note',
    blurb: 'Formula, variables, shortcuts',
    body: `# Formula name

## Formula
> [!formula]
> 

## Variables


## Derivation


## Solved example
> [!example]


## Shortcut
> [!tip]


## Common mistakes
> [!mistake]

`,
  },
  {
    kind: 'revision',
    label: 'Short revision',
    blurb: 'One-liners, facts, shortcuts',
    body: `# Quick revision

## One-line concepts
- 

## Important facts
> [!important]


## Formulas
> [!formula]


## Shortcuts
> [!tip]


## Frequently confused
> [!remember]

`,
  },
  {
    kind: 'mistake',
    label: 'Mistake note',
    blurb: 'Wrong approach → correct fix',
    body: `# Mistake — topic

## Original question


## My incorrect approach


## Correct approach
> [!example]


## Why I made the mistake
> [!mistake]


## How to avoid it
> [!remember]

`,
  },
  {
    kind: 'current-affairs',
    label: 'Current affairs',
    blurb: 'Date, event, exam relevance',
    body: `# CA — headline

## Date


## Category
- Economy / Banking / Polity / IR / Schemes

## Event


## Important figures


## Organizations


## Exam relevance
> [!important]

`,
  },
]

export function templateForKind(kind: NoteKind): NoteTemplate {
  return NOTE_TEMPLATES.find((t) => t.kind === kind) ?? NOTE_TEMPLATES[0]!
}

/** Cornell layout — cue | notes | summary (uses revision kind). */
export const CORNELL_TEMPLATE_BODY = `# Cornell notes — topic

| Cue / questions | Notes |
| --- | --- |
| What is…? | |
| Why does…? | |
| How to recall? | |

## Summary


## Convert cues
- Turn cue questions into Recall Studio prompts with ==answers==.
`

export const TEMPLATE_GALLERY: Array<{
  id: string
  label: string
  blurb: string
  kind: NoteKind
  body?: string
}> = [
  ...NOTE_TEMPLATES.map((t) => ({
    id: t.kind,
    label: t.label,
    blurb: t.blurb,
    kind: t.kind,
    body: t.body,
  })),
  {
    id: 'cornell',
    label: 'Cornell notes',
    blurb: 'Cue column, notes, summary',
    kind: 'revision' as NoteKind,
    body: CORNELL_TEMPLATE_BODY,
  },
]

export const NOTE_KIND_LABELS: Record<NoteKind, string> = {
  blank: 'Blank',
  concept: 'Concept',
  formula: 'Formula',
  revision: 'Revision',
  mistake: 'Mistake',
  'current-affairs': 'Current affairs',
}
