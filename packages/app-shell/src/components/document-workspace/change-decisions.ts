import type {
  DocumentChangeWire,
  DocumentModelWire,
  DocumentTrackedChangeDecisionRequest,
} from '@obiter/contracts'
import { ApiError } from '../../api'
import {
  itemDecidable,
  itemLead,
  itemMembers,
  type ReviewItem,
} from './review-items'

export type DecisionAction = DocumentTrackedChangeDecisionRequest['action']

type UndecidableChange = NonNullable<
  DocumentModelWire['undecidableChanges']
>[number]

export type LeftForWord = {
  label: string
  author?: string
  count: number
}

const LEFT_LABELS = {
  'table-cell': 'Table cells',
  'table-formatting': 'Table formatting',
  'section-formatting': 'Section formatting',
  'paragraph-numbering': 'Paragraph numbering',
  'custom-xml': 'Custom XML',
  equation: 'Part of an equation',
  'unsupported-place': 'Formatting',
  'content-control-boundary': 'Paragraph break',
  'no-next-paragraph': 'Paragraph break',
  'section-break': 'Section break',
} satisfies Record<UndecidableChange['reason'], string>

const REFUSALS = {
  'content-control-boundary':
    'This paragraph break is at the edge of a content control, so it can only be decided in Word.',
  'no-next-paragraph':
    'There is no paragraph after this break for its text to join.',
  'section-break':
    'This paragraph ends a section, so its break can only be decided in Word.',
  'table-cell':
    'The table cell after this paragraph was itself added, deleted or merged. Decide this in Word.',
  'undecided-cell-break': 'Decide the paragraph break in the table cell first.',
  'undecided-cell-move': 'Decide the move in the table after this first.',
  'undecided-table-row': 'Decide the table row after this paragraph first.',
} satisfies Record<NonNullable<ApiError['reason']>, string>

export function changesLeftForWord(model: DocumentModelWire | undefined) {
  const groups = new Map<string, LeftForWord>()
  for (const { changeId, reason, author } of model?.undecidableChanges ?? []) {
    if (changeId !== undefined) continue
    const label = LEFT_LABELS[reason]
    const key = JSON.stringify([label, author])
    const count = (groups.get(key)?.count ?? 0) + 1
    groups.set(key, { label, count, ...(author ? { author } : {}) })
  }
  return [...groups.values()]
}

export function undecidableReason(change: DocumentChangeWire) {
  if (change.undecidable === 'unsupported-move') {
    return 'This move cannot be decided here; it stays listed and unchanged in the document.'
  }
  if (change.undecidable === 'missing-property-snapshot') {
    return 'This formatting change does not record the properties it replaced, so it cannot be decided.'
  }
  return undefined
}

export function itemReason(
  item: ReviewItem,
  action: DecisionAction,
  changeReason: (
    change: DocumentChangeWire,
    action: DecisionAction,
  ) => string | undefined,
) {
  if (itemDecidable(item))
    return itemMembers(item)
      .map((change) => changeReason(change, action))
      .find((reason) => reason !== undefined)
  const lead = itemLead(item)
  return (
    undecidableReason(lead) ??
    (lead.kind === 'move'
      ? "This move's two halves could not be paired here, so it cannot be decided. It stays listed and unchanged in the document."
      : 'This change cannot be decided here; it stays listed and unchanged in the document.')
  )
}

export function refusedActions(model: DocumentModelWire | undefined) {
  return new Map(
    (model?.undecidableChanges ?? []).flatMap(({ changeId, decision }) =>
      changeId && decision ? [[changeId, decision] as const] : [],
    ),
  )
}

export function onlyInWord(action: DecisionAction) {
  return `This can only be ${action}ed in Word.`
}

export function newChangesNotice(count: number) {
  return count === 1
    ? '1 new change needs a decision.'
    : `${String(count)} new changes need a decision.`
}

export function refusalReason(error: ApiError) {
  return error.reason && REFUSALS[error.reason]
}

const UNCONFIRMED =
  "We couldn't confirm whether the decision was saved. Reload before deciding again."

function statusFailure(status: number) {
  if (status === 401)
    return 'Your session expired. Sign in again before deciding changes.'
  if (status === 403 || status === 404)
    return 'You no longer have access to decide changes in this document.'
  if (status === 409)
    return 'The document changed before this decision was saved. Reload and review it again.'
  if (status === 429)
    return 'Too many decision requests. Wait a moment and try again.'
  if (status === 400 || status === 422)
    return 'This decision could not be applied, so nothing was changed.'
  return UNCONFIRMED
}

export function decisionFailure(
  error: unknown,
  changes: readonly DocumentChangeWire[],
  changeIds: readonly string[],
) {
  if (!(error instanceof ApiError)) return UNCONFIRMED
  if (error.code !== 'validation_failed') return statusFailure(error.status)
  const refusal = refusalReason(error)
  if (refusal) return refusal
  const chosen = changes.filter(({ id }) => changeIds.includes(id))
  const paragraphId = chosen[0]?.paragraphId
  const waitsForOthers =
    paragraphId !== undefined &&
    chosen.every(isParagraphBreak) &&
    changes.some(
      (change) =>
        change.paragraphId === paragraphId &&
        !changeIds.includes(change.id) &&
        change.undecidable === undefined,
    )
  return waitsForOthers
    ? 'Decide the other changes in this paragraph first.'
    : "That change couldn't be decided. Nothing was changed."
}

function isParagraphBreak(change: DocumentChangeWire) {
  return (
    (change.kind === 'insert' || change.kind === 'delete') &&
    !change.inlinePosition &&
    change.text === ''
  )
}
