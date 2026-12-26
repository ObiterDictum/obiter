import { Button, cn } from '@obiter/ui'
import { formatDateTime } from '../../format'
import { itemDecidable, isParagraphMarkChange, itemLead } from './review-items'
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

function detailedKind(row: Extract<ScriboReviewRow, { kind: 'change' }>) {
  const item = row.item
  if (item.kind === 'paragraph' || item.kind === 'move') return true
  if (item.kind === 'change')
    return item.change.kind === 'property' || isParagraphMarkChange(item.change)
  return false
}

export function ChangeCard({
  row,
  active,
  current,
  canEdit,
  blocked,
  reason,
  onSelect,
  onAccept,
  onReject,
}: {
  row: Extract<ScriboReviewRow, { kind: 'change' }>
  active: boolean
  current: boolean
  canEdit: boolean
  blocked: boolean
  reason: string | undefined
  onSelect: () => void
  onAccept: () => void
  onReject: () => void
}) {
  const item = row.item
  const undecidable = !itemDecidable(item)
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
          <span className="srp-author">{row.author}</span>
          <span className="srp-date">
            {row.date ? formatDateTime(row.date) : 'No date'}
          </span>
        </span>
        {active || detailedKind(row) || undecidable ? (
          <span className="srp-kind">{row.label}</span>
        ) : null}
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
            disabled={blocked}
            title={reason}
            onClick={onReject}
          >
            Reject
          </Button>
          <Button
            variant="primary"
            size="sm"
            className="srp-control"
            disabled={blocked}
            title={reason}
            onClick={onAccept}
          >
            Accept
          </Button>
        </div>
      ) : null}
      {(active || undecidable) && reason ? (
        <p className="srp-reason" role="note">
          {reason}
        </p>
      ) : null}
    </li>
  )
}
