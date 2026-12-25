import type {
  DocumentChangeSubject,
  DocumentChangeWire,
} from '@obiter/contracts'

export type ReviewItem =
  | { kind: 'change'; id: string; change: DocumentChangeWire }
  | {
      kind: 'replacement'
      id: string
      members: DocumentChangeWire[]
      lead: DocumentChangeWire
    }
  | {
      kind: 'move'
      id: string
      members: DocumentChangeWire[]
      lead: DocumentChangeWire
    }

export function reviewItems(
  changes: readonly DocumentChangeWire[],
): ReviewItem[] {
  const byId = new Map(changes.map((change) => [change.id, change]))
  const links = new Map<string, string[]>()
  const moved = new Map<string, DocumentChangeWire>()
  for (const change of changes) {
    const partner =
      change.moveId !== undefined
        ? moved.get(change.moveId)
        : change.pairId === undefined
          ? undefined
          : byId.get(change.pairId)
    if (change.moveId !== undefined && !partner)
      moved.set(change.moveId, change)
    if (change.kind !== 'move' || partner?.kind !== 'move') continue
    for (const [from, to] of [
      [change.id, partner.id],
      [partner.id, change.id],
    ] as const) {
      const existing = links.get(from)
      if (!existing) links.set(from, [to])
      else if (!existing.includes(to)) existing.push(to)
    }
  }
  const claimed = new Set<string>()
  const items: ReviewItem[] = []
  for (const change of changes) {
    if (claimed.has(change.id)) continue
    claimed.add(change.id)
    const members: DocumentChangeWire[] = [change]
    for (let index = 0; index < members.length; index += 1) {
      const member = members[index]
      if (!member) continue
      for (const next of links.get(member.id) ?? []) {
        if (claimed.has(next)) continue
        claimed.add(next)
        const linked = byId.get(next)
        if (linked) members.push(linked)
      }
    }
    items.push(
      change.kind === 'move'
        ? { kind: 'move', id: change.id, members, lead: change }
        : { kind: 'change', id: change.id, change },
    )
  }
  return mergeUnpairedMoves(mergeReplacements(items))
}

function replacementPair(left: ReviewItem, right: ReviewItem): boolean {
  if (left.kind !== 'change' || right.kind !== 'change') return false
  const a = left.change
  const b = right.change
  if (a.undecidable !== undefined || b.undecidable !== undefined) return false
  if (!(
    (a.kind === 'delete' && b.kind === 'insert') ||
    (a.kind === 'insert' && b.kind === 'delete')
  ))
    return false
  if (!a.author || a.author !== b.author) return false
  if (a.storyPartName !== b.storyPartName || !a.paragraphId) return false
  if (a.paragraphId !== b.paragraphId) return false
  if (!a.inlinePosition || !b.inlinePosition) return false
  return a.inlinePosition.beforeRunId === b.inlinePosition.beforeRunId
}

function mergeReplacements(items: ReviewItem[]): ReviewItem[] {
  const merged: ReviewItem[] = []
  for (const item of items) {
    const previous = merged.at(-1)
    if (previous && replacementPair(previous, item) && item.kind === 'change') {
      const first = previous.kind === 'change' ? previous : undefined
      if (!first) {
        merged.push(item)
        continue
      }
      const members = [first.change, item.change]
      merged[merged.length - 1] = {
        kind: 'replacement',
        id: first.id,
        members,
        lead:
          members.find((change) => change.kind === 'insert') ?? first.change,
      }
      continue
    }
    merged.push(item)
  }
  return merged
}

function mergeUnpairedMoves(items: ReviewItem[]): ReviewItem[] {
  const merged: ReviewItem[] = []
  for (const item of items) {
    if (
      item.kind !== 'move' ||
      item.members.length !== 1 ||
      !unpaired(item.members[0])
    ) {
      merged.push(item)
      continue
    }
    const twin = merged.find(
      (candidate): candidate is Extract<ReviewItem, { kind: 'move' }> =>
        candidate.kind === 'move' &&
        candidate.members.length === 1 &&
        unpaired(candidate.members[0]) &&
        candidate.lead.text === item.lead.text,
    )
    if (!twin) {
      merged.push(item)
      continue
    }
    twin.members.push(item.lead)
  }
  return merged
}

const unpaired = (change: DocumentChangeWire | undefined) =>
  change?.pairId === undefined && change?.moveId === undefined

export function itemChangeIds(item: ReviewItem) {
  return item.kind === 'change'
    ? [item.change.id]
    : item.members.map((m) => m.id)
}

export function itemMembers(item: ReviewItem) {
  return item.kind === 'change' ? [item.change] : item.members
}

export function itemUnpairable(item: ReviewItem) {
  return item.kind === 'move' && item.members.every(unpaired)
}

export function itemDecidable(item: ReviewItem) {
  if (item.kind === 'change') return item.change.undecidable === undefined
  if (item.kind === 'replacement')
    return item.members.every((member) => member.undecidable === undefined)
  if (item.members.length > 1 && item.members.every(unpaired)) return false
  return item.members.every((member) => member.undecidable === undefined)
}

export function itemDecisionIds(item: ReviewItem) {
  if (item.kind === 'replacement') return itemChangeIds(item)
  return [itemLead(item).id]
}

export function itemLead(item: ReviewItem) {
  return item.kind === 'change' ? item.change : item.lead
}

export type ReviewCounts = {
  changes: number
  moves: number
  manualMoves: number
  undecidable: number
}

export function reviewCounts(items: readonly ReviewItem[]): ReviewCounts {
  const moves = items.filter((item) => item.kind === 'move')
  return {
    changes: items.length - moves.length,
    moves: moves.length,
    manualMoves: moves.filter((item) => !itemDecidable(item)).length,
    undecidable: items.filter((item) => !itemDecidable(item)).length,
  }
}

function plural(count: number, one: string, many = `${one}s`) {
  return `${String(count)} ${count === 1 ? one : many}`
}

export function reviewCountsLabel(counts: ReviewCounts, comments: number) {
  const parts = [plural(counts.changes, 'change')]
  if (comments > 0) parts.push(plural(comments, 'comment'))
  if (counts.moves > 0) {
    parts.push(
      counts.manualMoves === counts.moves
        ? `${plural(counts.moves, 'move')} requiring manual review`
        : plural(counts.moves, 'move'),
    )
    if (counts.manualMoves > 0 && counts.manualMoves < counts.moves)
      parts[parts.length - 1] =
        `${plural(counts.moves, 'move')} (${String(counts.manualMoves)} requiring manual review)`
  }
  return parts.join(' · ')
}

const SUBJECT_LABELS = {
  'table-row': 'Table row',
  'paragraph-numbering': 'Paragraph numbering',
  equation: 'Equation',
  properties: 'Formatting',
} satisfies Record<DocumentChangeSubject['subject'], string>

function subjectLabel(
  { kind }: DocumentChangeWire,
  { subject }: DocumentChangeSubject,
) {
  const label = SUBJECT_LABELS[subject]
  if (kind === 'insert') return `${label} added`
  return kind === 'delete' ? `${label} deleted` : label
}

export function itemKindLabel(
  item: ReviewItem,
  subject?: DocumentChangeSubject,
) {
  if (subject) return subjectLabel(itemLead(item), subject)
  if (item.kind === 'replacement') return 'Replacement'
  if (item.kind === 'move') {
    const { lead } = item
    if (itemUnpairable(item)) return "Move · can't be paired"
    if (item.members.length > 1) return 'Move'
    return lead.kind === 'move' && lead.direction === 'from'
      ? 'Move · moved from'
      : 'Move · moved to'
  }
  switch (item.change.kind) {
    case 'insert':
      return 'Insertion'
    case 'delete':
      return 'Deletion'
    case 'property':
      return 'Formatting'
    case 'move':
      return 'Move'
  }
}
