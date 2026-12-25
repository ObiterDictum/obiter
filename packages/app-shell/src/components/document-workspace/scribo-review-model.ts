import type {
  DocumentChangeWire,
  DocumentComment,
  DocumentCommentAnchor,
  DocumentImportedComment,
  DocumentImportedCommentThread,
  DocumentModelWire,
} from '@obiter/contracts'
import { inlineChanges } from '../../document-inline-changes'
import {
  effectiveParagraph,
  paragraphPlainText,
  paragraphRunStart,
} from '../../document-model-text'
import {
  itemChangeIds,
  itemLead,
  itemMembers,
  reviewItems,
  type ReviewItem,
} from './review-items'

export type ScriboReviewFilter = 'all' | 'change' | 'comment'

export type ChangeTextSegment = {
  kind: 'same' | 'deleted' | 'added'
  text: string
}

export type ScriboReviewRow =
  | {
      kind: 'change'
      rowId: string
      id: string
      item: ReviewItem
      label: string
      author: string
      date: string | null
      segments: ChangeTextSegment[]
      order: readonly [number, number, number]
    }
  | {
      kind: 'comment'
      rowId: string
      id: string
      comment: DocumentComment
      imported: false
      author: string
      authorId: string | null
      formerMember: boolean
      date: string | null
      body: string
      quote: string
      resolved: boolean
      anchor: DocumentCommentAnchor | null
      order: readonly [number, number, number]
    }
  | {
      kind: 'comment'
      rowId: string
      id: string
      comment: DocumentImportedCommentThread
      imported: true
      author: string
      authorId: string | null
      formerMember: boolean
      date: string | null
      body: string
      quote: string
      resolved: boolean
      anchor: DocumentCommentAnchor | null
      order: readonly [number, number, number]
    }

type Drafts = Record<string, string> | undefined

function paragraphAt(model: DocumentModelWire, paragraphId: string) {
  for (const story of model.stories) {
    const paragraph = story.paragraphs.find((item) => item.id === paragraphId)
    if (paragraph) return { paragraph, story }
  }
  return undefined
}

function reliableClause(
  model: DocumentModelWire,
  paragraphId: string | undefined,
  drafts: Drafts,
) {
  if (!paragraphId) return undefined
  const found = paragraphAt(model, paragraphId)
  if (!found) return undefined
  const text = paragraphPlainText(effectiveParagraph(found.paragraph, drafts))
  const match =
    /^\s*((?:\d+\.)*\d+)(?:\.\s+|\.$|\)\s+)/u.exec(text) ??
    /^\s*(\d+(?:\.\d+)+)\s+/u.exec(text)
  return match?.[1]
}

function itemLabel(model: DocumentModelWire, item: ReviewItem, drafts: Drafts) {
  const lead = itemLead(item)
  const base =
    item.kind === 'replacement'
      ? 'Replaced text'
      : item.kind === 'move'
        ? 'Moved text'
        : lead.kind === 'insert'
          ? 'Added text'
          : lead.kind === 'delete'
            ? 'Deleted text'
            : 'Formatting'
  const clause = reliableClause(model, lead.paragraphId, drafts)
  return clause ? `${base} in clause ${clause}` : base
}

function itemOrder(
  model: DocumentModelWire,
  item: ReviewItem,
  sequence: number,
  drafts: Drafts,
): readonly [number, number, number] {
  const lead = itemLead(item)
  const found = lead.paragraphId
    ? paragraphAt(model, lead.paragraphId)
    : undefined
  if (!found || !lead.paragraphId) {
    return [Number.MAX_SAFE_INTEGER, 0, sequence]
  }
  const storyIndex = model.stories.indexOf(found.story)
  const paragraphIndex = found.story.paragraphs.indexOf(found.paragraph)
  const runId = lead.inlinePosition?.beforeRunId ?? undefined
  const offset = runId
    ? paragraphRunStart(effectiveParagraph(found.paragraph, drafts), runId)
    : 0
  return [storyIndex * 100_000 + paragraphIndex, offset, sequence]
}

function sentenceBoundary(text: string, index: number) {
  const char = text[index]
  if (char !== '.' && char !== '!' && char !== '?') return -1
  let next = index + 1
  while (next < text.length && /["'”’)\]]/u.test(text[next] ?? '')) next += 1
  return next === text.length || /\s/u.test(text[next] ?? '') ? next : -1
}

function sentenceRange(text: string, start: number, end: number) {
  let from = 0
  for (let index = Math.min(start, text.length) - 1; index >= 0; index -= 1) {
    const boundary = sentenceBoundary(text, index)
    if (boundary < 0 || boundary > start) continue
    let next = boundary
    while (next < text.length && /\s/u.test(text[next] ?? '')) next += 1
    from = next
    break
  }
  let to = text.length
  for (let index = Math.max(end - 1, 0); index < text.length; index += 1) {
    const boundary = sentenceBoundary(text, index)
    if (boundary < 0) continue
    to = boundary
    break
  }
  while (from < to && /\s/u.test(text[from] ?? '')) from += 1
  while (to > from && /\s/u.test(text[to - 1] ?? '')) to -= 1
  return to > from ? { from, to } : { from: 0, to: text.length }
}

type ProjectedSpan = {
  from: number
  to: number
  deleted: boolean
  change: DocumentChangeWire
}

function segmentsFor(
  text: string,
  spans: readonly ProjectedSpan[],
  range: { from: number; to: number },
): ChangeTextSegment[] {
  const ordered = [...spans].sort((left, right) => left.from - right.from)
  const segments: ChangeTextSegment[] = []
  const push = (kind: ChangeTextSegment['kind'], value: string) => {
    if (!value) return
    const previous = segments.at(-1)
    if (previous && previous.kind !== 'same' && kind !== 'same') {
      if (previous.kind !== kind) {
        const earlier = previous.text.at(-1) ?? ''
        const later = value[0] ?? ''
        if (earlier !== ' ' && later !== ' ') {
          segments.push({ kind: 'same', text: ' ' })
        }
      }
    }
    if (previous && previous.kind === kind && kind === 'same') {
      previous.text += value
      return
    }
    segments.push({ kind, text: value })
  }
  let cursor = range.from
  for (const span of ordered) {
    const start = Math.max(span.from, range.from)
    const end = Math.min(span.to, range.to)
    if (end <= start) continue
    if (start < cursor) continue
    if (start > cursor) push('same', text.slice(cursor, start))
    push(span.deleted ? 'deleted' : 'added', text.slice(start, end))
    cursor = end
  }
  if (cursor < range.to) push('same', text.slice(cursor, range.to))
  return segments
}

function changeSegments(
  model: DocumentModelWire,
  item: ReviewItem,
  drafts: Drafts,
): ChangeTextSegment[] {
  const ids = new Set(itemChangeIds(item))
  const members = itemMembers(item)
  const candidates = [
    ...new Set(
      members
        .map((member) => member.paragraphId)
        .filter((id): id is string => id !== undefined),
    ),
  ]
  for (const paragraphId of candidates) {
    const found = paragraphAt(model, paragraphId)
    if (!found) continue
    const projection = inlineChanges(
      effectiveParagraph(found.paragraph, drafts),
      model.changes,
      found.story.partName,
    )
    const spans = projection.spans.filter((span) => ids.has(span.change.id))
    if (spans.length === 0) continue
    const start = Math.min(...spans.map((span) => span.from))
    const end = Math.max(...spans.map((span) => span.to))
    const range = sentenceRange(projection.text, start, end)
    return segmentsFor(projection.text, projection.spans, range)
  }
  const first = candidates[0]
  const found = first ? paragraphAt(model, first) : undefined
  if (!found) {
    const lead = itemLead(item)
    if (!lead.text) return []
    const kind =
      lead.kind === 'delete' ||
      (lead.kind === 'move' && lead.direction === 'from')
        ? 'deleted'
        : 'added'
    return [{ kind, text: lead.text }]
  }
  const projection = inlineChanges(
    effectiveParagraph(found.paragraph, drafts),
    model.changes,
    found.story.partName,
  )
  const text = projection.text.trim()
  if (text === '') return []
  if (projection.spans.length > 0) {
    const range = sentenceRange(
      projection.text,
      projection.spans[0]!.from,
      projection.spans[0]!.to,
    )
    return segmentsFor(projection.text, projection.spans, range)
  }
  const clipped = text.length > 180 ? `${text.slice(0, 180)}…` : text
  return [{ kind: 'same', text: clipped }]
}

function commentQuote(
  model: DocumentModelWire,
  anchor: DocumentCommentAnchor | null,
  drafts: Drafts,
) {
  if (!anchor) return ''
  const first = paragraphAt(model, anchor.paragraphId)
  if (!first) return ''
  const lastId = anchor.endParagraphId ?? anchor.paragraphId
  const firstText = paragraphPlainText(
    effectiveParagraph(first.paragraph, drafts),
  )
  const same = lastId === anchor.paragraphId
  const text = same
    ? firstText.slice(anchor.startOffset, anchor.endOffset)
    : `${firstText.slice(anchor.startOffset)} … ${paragraphPlainText(
        effectiveParagraph(
          paragraphAt(model, lastId)?.paragraph ?? first.paragraph,
          drafts,
        ),
      ).slice(0, anchor.endOffset)}`
  const trimmed = text.trim().replace(/\s+/gu, ' ')
  if (trimmed === '') return ''
  return trimmed.length > 80 ? `${trimmed.slice(0, 80)}…` : trimmed
}

function commentOrder(
  model: DocumentModelWire,
  anchor: DocumentCommentAnchor | null,
  sequence: number,
): readonly [number, number, number] {
  if (!anchor) return [Number.MAX_SAFE_INTEGER, 0, sequence]
  for (const [storyIndex, story] of model.stories.entries()) {
    const paragraphIndex = story.paragraphs.findIndex(
      (paragraph) => paragraph.id === anchor.paragraphId,
    )
    if (paragraphIndex >= 0) {
      return [
        storyIndex * 100_000 + paragraphIndex,
        anchor.startOffset,
        sequence,
      ]
    }
  }
  return [Number.MAX_SAFE_INTEGER, 0, sequence]
}

export function scriboReviewRows({
  model,
  changes,
  comments,
  importedComments,
  drafts,
}: {
  model: DocumentModelWire | undefined
  changes: readonly DocumentChangeWire[]
  comments: readonly DocumentComment[]
  importedComments: readonly DocumentImportedCommentThread[]
  drafts?: Record<string, string>
}): ScriboReviewRow[] {
  if (!model) return []
  const rows: ScriboReviewRow[] = []
  reviewItems(changes).forEach((item, index) => {
    const lead = itemLead(item)
    rows.push({
      kind: 'change',
      rowId: `change:${item.id}`,
      id: item.id,
      item,
      label: itemLabel(model, item, drafts),
      author: lead.author ?? 'Unknown author',
      date: lead.date ?? null,
      segments: changeSegments(model, item, drafts),
      order: itemOrder(model, item, index, drafts),
    })
  })
  comments.forEach((comment, index) => {
    rows.push({
      kind: 'comment',
      rowId: `comment:${comment.id}`,
      id: comment.id,
      comment,
      imported: false,
      author: comment.author.name,
      authorId: comment.author.id,
      formerMember: comment.author.formerMember === true,
      date: comment.createdAt,
      body: comment.body,
      quote: commentQuote(model, comment.anchor, drafts),
      resolved: comment.resolvedAt !== null,
      anchor: comment.anchor,
      order: commentOrder(model, comment.anchor, index),
    })
  })
  importedComments.forEach((comment, index) => {
    const anchor = comment.anchor
    rows.push({
      kind: 'comment',
      rowId: `comment:${comment.id}`,
      id: comment.id,
      comment,
      imported: true,
      author: comment.author ?? 'Unknown author',
      authorId: null,
      formerMember: false,
      date: comment.createdAt,
      body: comment.body,
      quote: commentQuote(model, anchor, drafts),
      resolved: comment.resolved,
      anchor,
      order: commentOrder(model, anchor, comments.length + index),
    })
  })
  return rows.sort((left, right) => {
    for (let index = 0; index < 3; index += 1) {
      const difference = left.order[index]! - right.order[index]!
      if (difference !== 0) return difference
    }
    return 0
  })
}

export function scriboReviewCounts(rows: readonly ScriboReviewRow[]) {
  const changes = rows.filter((row) => row.kind === 'change').length
  const comments = rows.filter((row) => row.kind === 'comment').length
  return { all: rows.length, changes, comments }
}

export function reviewCommentMarks(
  comments: readonly DocumentComment[],
  importedComments: readonly DocumentImportedCommentThread[],
): DocumentImportedComment[] {
  return [
    ...comments.map((comment) => ({
      id: comment.id,
      ooxmlId: null,
      author: comment.author.name,
      createdAt: comment.createdAt,
      body: comment.body,
      bodyTruncated: false,
      paraId: comment.anchor.paragraphId,
      anchor: comment.anchor,
      resolved: comment.resolvedAt !== null,
      parentId: null,
    })),
    ...importedComments.map((comment) => ({
      id: comment.id,
      ooxmlId: comment.ooxmlId,
      author: comment.author,
      createdAt: comment.createdAt,
      body: comment.body,
      bodyTruncated: comment.bodyTruncated,
      paraId: comment.paraId,
      anchor: comment.anchor,
      resolved: comment.resolved,
      parentId: comment.parentId,
    })),
  ]
}

export function rowMatchesFilter(
  row: ScriboReviewRow,
  filter: ScriboReviewFilter,
) {
  if (filter === 'all') return true
  return filter === 'comment' ? row.kind === 'comment' : row.kind === 'change'
}
