# ExamPulse Notes Studio — Implementation Plan

## Audit summary (current state)

| Area | Finding |
|------|---------|
| Editor | `VideoNotesPad` + markdown text/image blocks (not TipTap). Slash menu, floating format, paste images, versions, cloze → qbank. |
| Storage | IndexedDB notes / notebooks / versions / canvas. Offline-first. Firebase syncs **meta index only**. |
| Organisation | `notebookId`, `starred`, `archived`, `trashedAt`, `linkedNoteIds`, `topicIds`, SM-2 `revision`. Tags field missing. `pinned` missing. |
| Surfaces | `/notes` home, `/notes/workspace` pad, `/notes/canvas` mind map, `/notes/highlights`. |
| Integrations | YouTube capture strong; PDF sticky notes **not** bridged into `VideoNoteEntry`; practice via cloze + highlights. |
| App chrome | Horizontal topbar + mobile bottom nav (not mock left rail). |

**Constraint:** Do not rebuild from scratch. Preserve IDB/LS/Firebase. Do **not** expand canvas/whiteboard (leave existing route). Prefer TipTap only in Phase 2 if compatible.

## Design system (Phase 1)

Scoped under `.ns-root` so the rest of ExamPulse can keep teal:

- Soft lavender paper `#F5F3FA`, white surfaces, purple accent `#6D5EFC`
- Gold for starred/pinned, soft shadows, 14–16px radii
- Body: existing Figtree; avoid Inter

## Phases

### Phase 1 — Dashboard + layout (this PR)
- Notes Studio design tokens
- Dashboard: bucket rail (All / Recent / Starred / Revision / Archived / Trash / Notebooks / Tags)
- Search, kind filters, sort, list / grid / compact views
- Pinned + starred, multi-select bulk archive/trash/star/restore/duplicate
- Mobile: search, filter sheet, FAB new note
- Safe optional fields: `pinned`, `tags[]`
- **Stop for approval** (no TipTap yet)

### Phase 2 — Premium editor
- Evaluate TipTap vs evolving current pad
- Slash commands, floating toolbar, reading mode polish
- Tabs / split remain on workspace

### Phase 3 — Knowledge graph
- Nested notebooks, tags CRUD, backlinks UI, `[[wiki]]` links

### Phase 4 — Highlights + capture
- Highlight manager depth, PDF/YouTube source refs, quick capture inbox

### Phase 5 — Recall + history
- Flashcard/cloze/SRS deepen, export PDF, merge/split, find-replace

## Non-goals (now)
- Infinite canvas / drawing whiteboard
- Replacing Firebase or wiping local data
- Purple theme on non-Notes pages
