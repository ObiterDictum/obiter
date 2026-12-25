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

type CommentRowBase = {
  kind: 'comment'
  rowId: string
  id: string
  author: string
  authorId: string | null
  formerMember: boolean
  date: string | null
  body: string
  quote: string
  resolved: boolean
  anchor: DocumentCommentAnchor | null
  order: number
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
      order: number
    }
  | (CommentRowBase & { comment: DocumentComment; imported: false })
  | (CommentRowBase & {
      comment: DocumentImportedCommentThread
      imported: true
    })

function sentenceRange(text: string, start: number, end: number) {
  const before = text.slice(0, start)
  const lead = Math.max(
    before.lastIndexOf('. '),
    before.lastIndexOf('! '),
    before.lastIndexOf('? '),
  )
  let from = lead >= 0 ? lead + 2 : 0
  const stop = /[.!?](?=\s|$)/u.exec(text.slice(end))
  let to = stop ? end + stop.index + 1 : text.length
  while (from < to && /\s/u.test(text[from] ?? '')) from += 1
  while (to > from && /\s/u.test(text[to - 1] ?? '')) to -= 1
  return { from, to }
}

function segmentsFor(
  text: string,
  spans: readonly {
    from: number
    to: number
    deleted: boolean
  }[],
  { from, to }: { from: number; to: number },
): ChangeTextSegment[] {
  const segments: ChangeTextSegment[] = []
  let cursor = from
  for (const span of spans
    .filter((span) => span.to > from && span.from < to)
    .sort((a, b) => a.from - b.from)) {
    const start = Math.max(span.from, from)
    const end = Math.min(span.to, to)
    if (start < cursor || end <= start) continue
    if (start > cursor)
      segments.push({ kind: 'same', text: text.slice(cursor, start) })
    segments.push({
      kind: span.deleted ? 'deleted' : 'added',
      text: text.slice(start, end),
    })
    cursor = end
  }
  if (cursor < to) segments.push({ kind: 'same', text: text.slice(cursor, to) })
  return segments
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
  const paragraphs = new Map<
    string,
    {
      paragraph: DocumentModelWire['stories'][number]['paragraphs'][number]
      partName: string
      order: number
    }
  >()
  let order = 0
  for (const story of model.stories)
    for (const paragraph of story.paragraphs) {
      paragraphs.set(paragraph.id, {
        paragraph,
        partName: story.partName,
        order,
      })
      order += 1
    }
  const textOf = (id: string | undefined) => {
    const found = id ? paragraphs.get(id) : undefined
    return found
      ? paragraphPlainText(effectiveParagraph(found.paragraph, drafts))
      : ''
  }
  const orderOf = (id: string | undefined, offset: number) => {
    const found = id ? paragraphs.get(id) : undefined
    return found ? found.order * 100_000 + offset : Number.MAX_SAFE_INTEGER
  }
  const clauseOf = (id: string | undefined) => {
    const text = textOf(id)
    return (
      /^\s*((?:\d+\.)*\d+)(?:\.\s+|\.$|\)\s+)/u.exec(text)?.[1] ??
      /^\s*(\d+(?:\.\d+)+)\s+/u.exec(text)?.[1]
    )
  }
  const quoteOf = (anchor: DocumentCommentAnchor | null) => {
    if (!anchor) return ''
    const start = textOf(anchor.paragraphId)
    const raw = anchor.endParagraphId
      ? `${start.slice(anchor.startOffset)} … ${textOf(anchor.endParagraphId).slice(0, anchor.endOffset)}`
      : start.slice(anchor.startOffset, anchor.endOffset)
    const trimmed = raw.trim().replace(/\s+/gu, ' ')
    return trimmed.length > 80 ? `${trimmed.slice(0, 80)}…` : trimmed
  }
  const changeSegments = (item: ReviewItem): ChangeTextSegment[] => {
    const ids = new Set(itemChangeIds(item))
    const lead = itemLead(item)
    const idsOfParagraphs = [
      ...new Set(
        itemMembers(item)
          .map((member) => member.paragraphId)
          .filter((id): id is string => id !== undefined),
      ),
    ]
    let fallback: ReturnType<typeof inlineChanges> | undefined
    for (const id of idsOfParagraphs) {
      const found = paragraphs.get(id)
      if (!found) continue
      const projection = inlineChanges(
        effectiveParagraph(found.paragraph, drafts),
        model.changes,
        found.partName,
      )
      fallback ??= projection
      const spans = projection.spans.filter((span) => ids.has(span.change.id))
      if (spans.length === 0) continue
      const start = Math.min(...spans.map((span) => span.from))
      const end = Math.max(...spans.map((span) => span.to))
      return segmentsFor(
        projection.text,
        projection.spans,
        sentenceRange(projection.text, start, end),
      )
    }
    if (!fallback) {
      if (!lead.text) return []
      const deleted =
        lead.kind === 'delete' ||
        (lead.kind === 'move' && lead.direction === 'from')
      return [{ kind: deleted ? 'deleted' : 'added', text: lead.text }]
    }
    const text = fallback.text.trim()
    if (!text) return []
    if (fallback.spans.length > 0) {
      const first = fallback.spans[0]!
      return segmentsFor(
        fallback.text,
        fallback.spans,
        sentenceRange(fallback.text, first.from, first.to),
      )
    }
    return [
      {
        kind: 'same',
        text: text.length > 180 ? `${text.slice(0, 180)}…` : text,
      },
    ]
  }
  const rows: ScriboReviewRow[] = []
  reviewItems(changes).forEach((item, index) => {
    const lead = itemLead(item)
    const found = lead.paragraphId
      ? paragraphs.get(lead.paragraphId)
      : undefined
    const runId = lead.inlinePosition?.beforeRunId ?? undefined
    const offset =
      found && runId
        ? paragraphRunStart(effectiveParagraph(found.paragraph, drafts), runId)
        : 0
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
    const clause = clauseOf(lead.paragraphId)
    rows.push({
      kind: 'change',
      rowId: `change:${item.id}`,
      id: item.id,
      item,
      label: clause ? `${base} in clause ${clause}` : base,
      author: lead.author ?? 'Unknown author',
      date: lead.date ?? null,
      segments: changeSegments(item),
      order: orderOf(lead.paragraphId, offset || index),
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
      quote: quoteOf(comment.anchor),
      resolved: comment.resolvedAt !== null,
      anchor: comment.anchor,
      order: orderOf(
        comment.anchor.paragraphId,
        comment.anchor.startOffset || index,
      ),
    })
  })
  importedComments.forEach((comment, index) => {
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
      quote: quoteOf(comment.anchor),
      resolved: comment.resolved,
      anchor: comment.anchor,
      order: orderOf(
        comment.anchor?.paragraphId,
        comment.anchor?.startOffset ?? comments.length + index,
      ),
    })
  })
  return rows.sort((left, right) => left.order - right.order)
}

export function scriboReviewCounts(rows: readonly ScriboReviewRow[]) {
  let changes = 0
  let comments = 0
  for (const row of rows) {
    if (row.kind === 'change') changes += 1
    else comments += 1
  }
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

export function reviewNavigation(
  rows: readonly ScriboReviewRow[],
  filter: ScriboReviewFilter,
  activeRowId: string | undefined,
) {
  const visible = rows.filter((row) => rowMatchesFilter(row, filter))
  const active = activeRowId
    ? rows.find((row) => row.rowId === activeRowId)
    : undefined
  const index = active
    ? visible.findIndex((row) => row.rowId === active.rowId)
    : -1
  return {
    visible,
    active,
    current: active && index >= 0 ? active : visible[0],
    index,
    canPrevious: index > 0,
    canNext: visible.length > 0 && (index < 0 || index < visible.length - 1),
  }
}

export function rowMatchesFilter(
  row: ScriboReviewRow,
  filter: ScriboReviewFilter,
) {
  return filter === 'all'
    ? true
    : filter === 'comment'
      ? row.kind === 'comment'
      : row.kind === 'change'
}
