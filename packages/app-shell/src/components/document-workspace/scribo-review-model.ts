import type {
  DocumentChangeWire,
  DocumentComment,
  DocumentCommentAnchor,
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
  buildCommentRow,
  type CommentRowBase,
  type Order,
} from './scribo-review-comments'
import {
  isParagraphMarkChange,
  itemChangeIds,
  itemKindLabel,
  itemLead,
  itemMembers,
  reviewItems,
  type ReviewItem,
} from './review-items'

export type ScriboReviewFilter = 'all' | 'change' | 'comment'

export type ChangeTextSegment = {
  kind: 'same' | 'deleted' | 'added' | 'other'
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
      clause: string | null
      segments: ChangeTextSegment[]
      short: ChangeTextSegment[]
      order: Order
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
    change: DocumentChangeWire
  }[],
  range: { from: number; to: number },
  ownIds: ReadonlySet<string>,
): ChangeTextSegment[] {
  const segments: ChangeTextSegment[] = []
  const push = (kind: ChangeTextSegment['kind'], value: string) => {
    if (!value) return
    const previous = segments.at(-1)
    if (previous?.kind === kind) {
      previous.text += value
      return
    }
    segments.push({ kind, text: value })
  }
  const inside = spans
    .filter((span) => span.to > range.from && span.from < range.to)
    .sort((a, b) => a.from - b.from)
  if (inside.length === 0) {
    push('same', text.slice(range.from, range.to))
    return segments
  }
  let cursor = range.from
  for (const span of inside) {
    const start = Math.max(span.from, range.from)
    const end = Math.min(span.to, range.to)
    if (start < cursor || end <= start) continue
    if (start > cursor) push('same', text.slice(cursor, start))
    push(
      ownIds.has(span.change.id)
        ? span.deleted
          ? 'deleted'
          : 'added'
        : ownIds.size > 0
          ? 'other'
          : 'same',
      text.slice(start, end),
    )
    cursor = end
  }
  if (cursor < range.to) push('same', text.slice(cursor, range.to))
  return segments
}

function clipText(text: string, limit: number) {
  return text.length > limit ? `${text.slice(0, limit)}…` : text
}

function clipSegments(segments: ChangeTextSegment[], limit: number) {
  let remaining = limit
  const clipped: ChangeTextSegment[] = []
  for (const segment of segments) {
    if (remaining <= 0) {
      const last = clipped.at(-1)
      if (last && !last.text.endsWith('…')) last.text += '…'
      break
    }
    if (segment.text.length <= remaining) {
      clipped.push({ ...segment })
      remaining -= segment.text.length
    } else {
      clipped.push({ ...segment, text: `${segment.text.slice(0, remaining)}…` })
      remaining = 0
    }
  }
  return clipped
}

function kindText(item: ReviewItem) {
  if (item.kind === 'replacement') return 'Replaced text'
  if (item.kind === 'paragraph')
    return item.direction === 'delete' ? 'Deleted paragraph' : 'Added paragraph'
  const lead = itemLead(item)
  if (item.kind === 'move') return 'Moved text'
  if (lead.kind === 'property')
    return lead.elementName === 'pPrChange'
      ? 'Paragraph formatting'
      : 'Character formatting'
  if (isParagraphMarkChange(lead))
    return lead.kind === 'insert'
      ? 'Added paragraph mark'
      : 'Deleted paragraph mark'
  if (lead.kind === 'insert') return 'Added text'
  if (lead.kind === 'delete') return 'Deleted text'
  return 'Formatting'
}

function subjectSegments(
  { kind }: DocumentChangeWire,
  text: string | undefined,
  label: string,
): ChangeTextSegment[] {
  if (!text) return [{ kind: 'same', text: label }]
  if (kind === 'insert') return [{ kind: 'added', text }]
  return [{ kind: kind === 'delete' ? 'deleted' : 'same', text }]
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
  let paragraphOrder = 0
  for (const story of model.stories)
    for (const paragraph of story.paragraphs) {
      paragraphs.set(paragraph.id, {
        paragraph,
        partName: story.partName,
        order: paragraphOrder,
      })
      paragraphOrder += 1
    }
  const changeSequence = new Map(
    model.changes.map((change, index) => [change.id, index]),
  )
  const textOf = (id: string | undefined) => {
    const found = id ? paragraphs.get(id) : undefined
    return found
      ? paragraphPlainText(effectiveParagraph(found.paragraph, drafts))
      : ''
  }
  const orderOf = (
    id: string | undefined,
    offset: number,
    sequence: number,
  ): Order => {
    const found = id ? paragraphs.get(id) : undefined
    return found
      ? [found.order, offset, sequence]
      : [Number.MAX_SAFE_INTEGER, 0, sequence]
  }
  const clauseNumber = (text: string) =>
    /^\s*((?:\d+\.)*\d+)(?:\.\s+|\.$|\)\s+)/u.exec(text)?.[1] ??
    /^\s*(\d+(?:\.\d+)+)\s+/u.exec(text)?.[1]
  const clauseOf = (id: string | undefined, fallback = '') =>
    clauseNumber(textOf(id)) ?? clauseNumber(fallback)
  const quoteOf = (anchor: DocumentCommentAnchor | null) => {
    if (!anchor) return ''
    const start = textOf(anchor.paragraphId)
    const raw = anchor.endParagraphId
      ? `${start.slice(anchor.startOffset)} … ${textOf(anchor.endParagraphId).slice(0, anchor.endOffset)}`
      : start.slice(anchor.startOffset, anchor.endOffset)
    const trimmed = raw.trim().replace(/\s+/gu, ' ')
    return clipText(trimmed, 80)
  }
  const changeSegments = (item: ReviewItem): ChangeTextSegment[] => {
    const ids = new Set(itemChangeIds(item))
    const members = itemMembers(item)
    const lead = itemLead(item)
    const paragraphIds = [
      ...new Set(
        members
          .map((member) => member.paragraphId)
          .filter((id): id is string => id !== undefined),
      ),
    ]
    let fallback: ReturnType<typeof inlineChanges> | undefined
    for (const id of paragraphIds) {
      const found = paragraphs.get(id)
      if (!found) continue
      const projection = inlineChanges(
        effectiveParagraph(found.paragraph, drafts),
        model.changes,
        found.partName,
      )
      fallback ??= projection
      const own = projection.spans.filter((span) => ids.has(span.change.id))
      if (own.length === 0) continue
      const range = sentenceRange(
        projection.text,
        Math.min(...own.map((span) => span.from)),
        Math.max(...own.map((span) => span.to)),
      )
      const segments = segmentsFor(
        projection.text,
        projection.spans,
        range,
        ids,
      )
      return appendMark(segments, members)
    }
    let segments: ChangeTextSegment[] = []
    if (fallback) {
      const text = fallback.text.trim()
      if (text) {
        const run = lead.runId
        const found = lead.paragraphId
          ? paragraphs.get(lead.paragraphId)
          : undefined
        const offset =
          found && run && found.paragraph.runs.some((item) => item.id === run)
            ? paragraphRunStart(
                effectiveParagraph(found.paragraph, drafts),
                run,
              )
            : 0
        const range =
          text.length <= 180 && !lead.inlinePosition
            ? sentenceRange(fallback.text, offset, offset + 1)
            : { from: 0, to: Math.min(fallback.text.length, 180) }
        segments = segmentsFor(fallback.text, fallback.spans, range, ids)
      }
    } else if (lead.text) {
      const deleted =
        lead.kind === 'delete' ||
        (lead.kind === 'move' && lead.direction === 'from')
      segments = [{ kind: deleted ? 'deleted' : 'added', text: lead.text }]
    }
    return appendMark(segments, members)
  }

  const appendMark = (
    segments: ChangeTextSegment[],
    members: readonly DocumentChangeWire[],
  ) => {
    const mark = members.find(isParagraphMarkChange)
    if (!mark) return segments
    const kind = mark.kind === 'delete' ? 'deleted' : 'added'
    const last = segments.at(-1)
    if (last?.kind === kind) last.text += '¶'
    else segments.push({ kind, text: '¶' })
    return segments
  }

  const makeShort = (
    item: ReviewItem,
    segments: ChangeTextSegment[],
  ): ChangeTextSegment[] => {
    const own = segments.filter(
      (segment) => segment.kind === 'deleted' || segment.kind === 'added',
    )
    if (own.length > 0) return clipSegments(own, 120)
    if (item.kind === 'change' && item.change.kind === 'property')
      return [{ kind: 'same', text: kindText(item) }]
    const lead = itemLead(item)
    const wording = lead.text ? clipText(lead.text, 90) : kindText(item)
    return [{ kind: 'same', text: wording }]
  }

  const rows: ScriboReviewRow[] = []
  const subjects = new Map(
    model.changeSubjects?.map((item) => [item.changeId, item]),
  )
  const items = reviewItems(changes, model.changeSubjects)
  for (const [index, item] of items.entries()) {
    const lead = itemLead(item)
    const found = lead.paragraphId
      ? paragraphs.get(lead.paragraphId)
      : undefined
    const paragraph = found
      ? effectiveParagraph(found.paragraph, drafts)
      : undefined
    let offset = 0
    if (paragraph) {
      if (lead.inlinePosition !== null) {
        const before = lead.inlinePosition.beforeRunId
        offset =
          before && paragraph.runs.some((run) => run.id === before)
            ? paragraphRunStart(paragraph, before, drafts)
            : paragraphPlainText(paragraph).length
      } else if (
        lead.runId &&
        paragraph.runs.some((run) => run.id === lead.runId)
      ) {
        offset = paragraphRunStart(paragraph, lead.runId, drafts)
      } else {
        offset = paragraphPlainText(paragraph).length
      }
    }
    const sequence = Math.min(
      ...itemChangeIds(item).map(
        (id) => changeSequence.get(id) ?? Number.MAX_SAFE_INTEGER,
      ),
      index,
    )
    const subject = subjects.get(lead.id)
    const base = subject ? itemKindLabel(item, subject) : kindText(item)
    const own = subject ? [] : changeSegments(item)
    const clause = clauseOf(
      lead.paragraphId,
      own.map((segment) => segment.text).join(''),
    )
    const segments = subject
      ? subjectSegments(lead, subject.text, clause ? base : 'No text')
      : own
    rows.push({
      kind: 'change',
      rowId: `change:${item.id}`,
      id: item.id,
      item,
      label: clause ? `${base} in clause ${clause}` : base,
      author: lead.author ?? 'Unknown author',
      date: lead.date ?? null,
      clause: clause ?? null,
      segments,
      short: subject ? clipSegments(segments, 120) : makeShort(item, segments),
      order: orderOf(lead.paragraphId, offset, sequence),
    })
  }
  comments.forEach((comment, index) => {
    const lost = !comment.anchorResolved
    const quote = lost ? '' : quoteOf(comment.anchor)
    rows.push(
      buildCommentRow(
        { imported: false, comment },
        quote,
        orderOf(comment.anchor.paragraphId, comment.anchor.startOffset, index),
        lost,
        lost
          ? null
          : (clauseOf(comment.anchor.paragraphId, quote) ??
              clauseOf(comment.anchor.paragraphId)),
      ),
    )
  })
  importedComments.forEach((comment, index) => {
    const lost = comment.anchor === null
    const quote = lost ? '' : quoteOf(comment.anchor)
    rows.push(
      buildCommentRow(
        { imported: true, comment },
        quote,
        orderOf(
          comment.anchor?.paragraphId,
          comment.anchor?.startOffset ?? 0,
          comments.length + index,
        ),
        lost,
        lost
          ? null
          : (clauseOf(comment.anchor?.paragraphId, quote) ??
              clauseOf(comment.anchor?.paragraphId)),
      ),
    )
  })
  return rows.sort(
    (left, right) =>
      left.order[0] - right.order[0] ||
      left.order[1] - right.order[1] ||
      left.order[2] - right.order[2],
  )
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

export { buildCommentRow, reviewCommentMarks } from './scribo-review-comments'
