import { Button, cn } from '@obiter/ui'
import { formatShortDate } from '../../format'
import type { DecisionAction, LeftForWord } from './change-decisions'
import { itemDecidable, itemLead } from './review-items'
import {
  type ChangeTextSegment,
  type ScriboReviewRow,
} from './scribo-review-model'

export function segmentText(segments: readonly ChangeTextSegment[]) {
  return segments
    .map((segment) => segment.text)
    .join('')
    .replace(/\s+/gu, ' ')
    .trim()
}

export function ChangeSentence({
  segments,
}: {
  segments: readonly ChangeTextSegment[]
}) {
  if (segments.length === 0)
    return <span className="text-muted">Paragraph break</span>
  return (
    <>
      {segments.map((segment, index) =>
        segment.kind === 'same' || segment.kind === 'other' ? (
          <span
            key={index}
            className={segment.kind === 'other' ? 'srp-other' : undefined}
          >
            {segment.text}
          </span>
        ) : segment.kind === 'deleted' ? (
          <del key={index} className="srp-del">
            {segment.text}
          </del>
        ) : (
          <ins key={index} className="srp-ins">
            {segment.text}
          </ins>
        ),
      )}
    </>
  )
}

export function ChangeCard({
  row,
  active,
  current,
  canEdit,
  blocked,
  reasonFor,
  onSelect,
  onAccept,
  onReject,
}: {
  row: Extract<ScriboReviewRow, { kind: 'change' }>
  active: boolean
  current: boolean
  canEdit: boolean
  blocked: boolean
  reasonFor: (action: DecisionAction) => string | undefined
  onSelect: () => void
  onAccept: () => void
  onReject: () => void
}) {
  const item = row.item
  const undecidable = !itemDecidable(item)
  const note = reasonFor('accept') ?? reasonFor('reject')
  const short = row.short.length > 0 ? row.short : row.segments
  const wording = segmentText(short) || itemLead(item).text || row.label
  const accessibleName = `${row.label} by ${row.author}: ${wording}`
  return (
    <li
      className={cn(
        'srp-card',
        active && 'srp-card-active',
        undecidable && 'srp-card-warning',
      )}
      aria-current={active ? 'true' : undefined}
      data-current={current ? 'true' : undefined}
      data-review-card-id={row.rowId}
    >
      <button
        type="button"
        className="srp-card-main"
        aria-label={accessibleName}
        onClick={onSelect}
      >
        <span className="srp-row-head">
          <span className="srp-author">
            {row.clause ? `Clause ${row.clause}` : row.label}
          </span>
          <span className="srp-date">
            {row.author} · {row.date ? formatShortDate(row.date) : 'No date'}
          </span>
        </span>
        <span className={active ? 'srp-sentence' : 'srp-sentence srp-compact'}>
          <ChangeSentence segments={active ? row.segments : short} />
        </span>
      </button>
      {active && canEdit && !undecidable ? (
        <div className="srp-actions">
          <Button
            variant="secondary"
            size="sm"
            className="srp-control"
            disabled={blocked || Boolean(reasonFor('reject'))}
            title={reasonFor('reject')}
            onClick={onReject}
          >
            Reject
          </Button>
          <Button
            variant="primary"
            size="sm"
            className="srp-control srp-primary"
            disabled={blocked || Boolean(reasonFor('accept'))}
            title={reasonFor('accept')}
            onClick={onAccept}
          >
            Accept
          </Button>
        </div>
      ) : null}
      {(active || undecidable) && note ? (
        <p className="srp-reason" role="note">
          {note}
        </p>
      ) : null}
    </li>
  )
}

export function WordOnlyChanges({ left }: { left: readonly LeftForWord[] }) {
  if (left.length === 0) return null
  return (
    <ul
      className="scribo-review-word-list"
      aria-label="Changes to decide in Word"
    >
      {left.map(({ label, author, count }) => (
        <li key={`${label}:${author ?? ''}`} className="srp-card">
          <span className="srp-row-head">
            <span className="srp-author">{label}</span>
            <span className="srp-date">{author ?? 'Unknown author'}</span>
          </span>
          <span className="srp-sentence">
            {count > 1
              ? `${String(count)} changes that can only be decided in Word.`
              : 'This can only be decided in Word.'}
          </span>
        </li>
      ))}
    </ul>
  )
}
