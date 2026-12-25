import { useState } from 'react'
import { Button, KeyboardHint } from '@obiter/ui'
import { Check, X } from '@obiter/ui/icons'
import type { DocumentChangeSubject } from '@obiter/contracts'
import type { DecisionAction } from './change-decisions'
import { labelledBreaks } from './inline-change-review'
import { changeText } from './review-change-text'
import type { ReviewItem } from './review-items'
import { itemKindLabel, itemLead } from './review-items'
import { reviewerStyle } from './reviewer-identity'

export function ReviewDecisionBar({
  item,
  location,
  position,
  total,
  subject,
  reasonFor,
  pending,
  canPrevious,
  canNext,
  onPrevious,
  onNext,
  onAccept,
  onReject,
}: {
  item?: ReviewItem
  location?: string
  position: number
  total: number
  subject?: DocumentChangeSubject
  reasonFor: (action: DecisionAction) => string | null | undefined
  pending: boolean
  canPrevious: boolean
  canNext: boolean
  onPrevious: () => void
  onNext: () => void
  onAccept: () => void
  onReject: () => void
}) {
  const lead = item ? itemLead(item) : undefined
  const text = item ? changeText(item, subject) : undefined
  const blocked = (action: DecisionAction) =>
    pending || !item || Boolean(reasonFor(action))
  const style = reviewerStyle(lead?.author)
  return (
    <div className="flex flex-col gap-2" aria-label="Decision bar">
      <div className="flex items-baseline justify-between gap-2">
        <p className="flex min-w-0 items-center gap-2 truncate text-item text-ink">
          {lead ? (
            <>
              <span
                data-reviewer={style.slot}
                className={`inline-flex size-5 shrink-0 items-center justify-center rounded-full text-caption font-medium ${style.surface} ${style.text}`}
                aria-hidden
              >
                {style.initials}
              </span>
              <span className="truncate">
                {lead.author ?? 'Unknown author'}
              </span>
              <span className="shrink-0 text-caption text-subtle">
                {itemKindLabel(item!, subject)}
              </span>
            </>
          ) : (
            'No change selected'
          )}
        </p>
        <p className="shrink-0 text-caption text-subtle">
          {item
            ? `${String(position)} of ${String(total)}`
            : `0 of ${String(total)}`}
        </p>
      </div>
      {location ? (
        <p className="truncate text-caption text-subtle">{location}</p>
      ) : null}

      <p className="text-caption break-words whitespace-pre-wrap text-muted">
        {text
          ? text.words
            ? labelledBreaks(text.words)
            : text.label
          : 'Choose a change in the list, or use Next.'}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            disabled={!canPrevious || pending}
            onClick={onPrevious}
          >
            Previous{' '}
            <span aria-hidden>
              <KeyboardHint>K</KeyboardHint>
            </span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={!canNext || pending}
            onClick={onNext}
          >
            Next{' '}
            <span aria-hidden>
              <KeyboardHint>J</KeyboardHint>
            </span>
          </Button>
        </div>
        {item ? (
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={blocked('reject')}
              title={reasonFor('reject') ?? undefined}
              onClick={onReject}
              iconStart={<X size={12} aria-hidden />}
            >
              Reject{' '}
              <span aria-hidden>
                <KeyboardHint>R</KeyboardHint>
              </span>
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={blocked('accept')}
              title={reasonFor('accept') ?? undefined}
              onClick={onAccept}
              iconStart={<Check size={12} aria-hidden />}
            >
              Accept{' '}
              <span aria-hidden>
                <KeyboardHint>A</KeyboardHint>
              </span>
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  )
}

export function ReviewBulkBar({
  count,
  acceptCount,
  rejectCount,
  versionNumber,
  reason,
  onAccept,
  onReject,
  onClear,
}: {
  count: number
  acceptCount: number
  rejectCount: number
  versionNumber?: number
  reason: string | null
  onAccept: () => void
  onReject: () => void
  onClear: () => void
}) {
  const [confirming, setConfirming] = useState(false)
  const label = changeCount(count)
  const accepting = changeCount(acceptCount)
  const rejecting = changeCount(rejectCount)
  if (confirming) {
    const next = (versionNumber ?? 1) + 1
    return (
      <div className="flex flex-col gap-2" aria-label="Confirm rejection">
        <p className="text-caption text-ink" role="alert">
          Reject {rejecting}? This saves version {next}. Version {next - 1}{' '}
          stays available.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setConfirming(false)}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={Boolean(reason)}
            onClick={() => {
              setConfirming(false)
              onReject()
            }}
            iconStart={<X size={12} aria-hidden />}
          >
            Reject {rejecting}
          </Button>
        </div>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2" aria-label="Bulk decision">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-caption text-ink">{label} selected</p>
        <Button
          variant="ghost"
          size="sm"
          aria-label="Clear selection"
          onClick={onClear}
        >
          Clear
        </Button>
      </div>
      {reason ? (
        <p className="text-caption text-muted" role="note">
          {reason}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={Boolean(reason) || rejectCount === 0}
          onClick={() => setConfirming(true)}
          iconStart={<X size={12} aria-hidden />}
        >
          Reject {rejecting}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={Boolean(reason) || acceptCount === 0}
          onClick={onAccept}
          iconStart={<Check size={12} aria-hidden />}
        >
          Accept {accepting}
        </Button>
      </div>
    </div>
  )
}

function changeCount(count: number) {
  return count === 1 ? '1 change' : `${String(count)} changes`
}
