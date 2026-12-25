import { useState } from 'react'
import { Button, EmptyState, Input, cn } from '@obiter/ui'
import { formatDateTime } from '../../format'
import { SegmentedControl } from '../../segmented-control'
import { itemDecidable, itemLead } from './review-items'
import {
  type ChangeTextSegment,
  type ScriboReviewFilter,
  type ScriboReviewRow,
} from './scribo-review-model'
import { ReviewCommentCard } from './comment-card'
import type { ChangeReview } from './use-change-review'
import type { WorkspaceCommentsPanelProps } from './use-workspace-comments'

const REMOVED =
  'mx-0.5 rounded-sm bg-danger-soft px-0.5 text-danger line-through'
const ADDED =
  'mx-0.5 rounded-sm bg-success-soft px-0.5 text-success no-underline'

export function ScriboReviewPanel({
  review,
  rows,
  counts,
  filter,
  onFilterChange,
  activeRowId,
  currentRowId,
  visible,
  canPrevious,
  canNext,
  onSelectRow,
  onStep,
  canEdit,
  comments,
  commentsLoadError,
  commentQuote,
  composing,
  onCancelComposing,
  onClose,
  notice,
  undoDecision,
  undoFailed,
  onUndoDecision,
}: {
  review: ChangeReview
  rows: readonly ScriboReviewRow[]
  counts: { all: number; changes: number; comments: number }
  filter: ScriboReviewFilter
  onFilterChange: (filter: ScriboReviewFilter) => void
  activeRowId: string | undefined
  currentRowId: string | undefined
  visible: readonly ScriboReviewRow[]
  canPrevious: boolean
  canNext: boolean
  onSelectRow: (row: ScriboReviewRow) => void
  onStep: (direction: -1 | 1) => void
  canEdit: boolean
  comments: WorkspaceCommentsPanelProps
  commentsLoadError: string | null
  commentQuote: string
  composing: boolean
  onCancelComposing: () => void
  onClose: () => void
  notice: string | null
  undoDecision: (() => void) | undefined
  undoFailed: boolean
  onUndoDecision: () => void
}) {
  const [showDeleted, setShowDeleted] = useState(false)
  const currentPosition = Math.max(
    visible.findIndex((row) => row.rowId === currentRowId),
    0,
  )
  const blocked = review.pending || Boolean(review.unavailable) || !canEdit

  return (
    <aside
      className="scribo-review-panel flex min-h-0 shrink-0 flex-col bg-surface text-ink"
      aria-label="Changes and comments"
    >
      <header className="scribo-review-panel-header">
        <h2 className="text-item text-ink">Changes and comments</h2>
        <Button
          variant="ghost"
          size="sm"
          className="srp-control"
          aria-label="Close Changes and comments"
          onClick={onClose}
        >
          Close
        </Button>
      </header>
      <div className="scribo-review-filters">
        <SegmentedControl<ScriboReviewFilter>
          label="Filter changes and comments"
          value={filter}
          onChange={(next) => {
            onFilterChange(next)
            setShowDeleted(false)
          }}
          options={[
            { value: 'all', label: `All ${String(counts.all)}` },
            { value: 'change', label: `Changes ${String(counts.changes)}` },
            { value: 'comment', label: `Comments ${String(counts.comments)}` },
          ]}
        />
      </div>
      <div className="scribo-review-body">
        {notice ? (
          <p className="srp-reason" role="status">
            {notice}
          </p>
        ) : null}
        {review.error ? (
          <p className="text-caption text-danger" role="alert">
            {review.error}
          </p>
        ) : null}
        {undoDecision ? (
          <div className="srp-reason" role="status">
            <p>
              {undoFailed
                ? 'The decision could not be undone. Try again, or restore the earlier version from History.'
                : 'Decision saved as a new version.'}
            </p>
            <Button
              size="sm"
              variant="secondary"
              className="srp-control"
              disabled={review.pending}
              onClick={onUndoDecision}
            >
              Undo decision
            </Button>
          </div>
        ) : null}
        {composing ? (
          <CommentComposer
            comments={comments}
            quote={commentQuote}
            onClose={onCancelComposing}
          />
        ) : null}
        {comments.commentsError ? (
          <p className="text-caption text-danger" role="alert">
            {comments.commentsError}
          </p>
        ) : null}
        {commentsLoadError ? (
          <p className="text-caption text-danger" role="alert">
            {commentsLoadError}
          </p>
        ) : null}
        {showDeleted ? (
          <DeletedComments comments={comments} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="Nothing to review"
            body="Tracked changes and comments appear here in document order."
            className="srp-empty"
          />
        ) : visible.length === 0 ? (
          <p className="text-caption text-muted">No items match this filter.</p>
        ) : (
          <ul className="scribo-review-list" aria-label="Changes and comments">
            {visible.map((row) => {
              const active = row.rowId === activeRowId
              const current = row.rowId === currentRowId
              if (row.kind === 'comment') {
                return (
                  <ReviewCommentCard
                    key={row.rowId}
                    row={row}
                    active={active}
                    current={current}
                    canEdit={canEdit}
                    comments={comments}
                    onSelect={() => onSelectRow(row)}
                  />
                )
              }
              const item = row.item
              const lead = itemLead(item)
              const undecidable = !itemDecidable(item)
              const reason = !canEdit
                ? 'This document is read-only.'
                : (review.unavailable ??
                  (undecidable
                    ? (review.undecidableReason(lead) ??
                      (lead.kind === 'move'
                        ? "This move's two halves could not be paired here, so it cannot be decided. It stays listed and unchanged in the document."
                        : 'This change cannot be decided here; it stays listed and unchanged in the document.'))
                    : undefined))
              return (
                <ChangeCard
                  key={row.rowId}
                  row={row}
                  active={active}
                  current={current}
                  canEdit={canEdit}
                  blocked={blocked}
                  reason={reason}
                  onSelect={() => onSelectRow(row)}
                  onAccept={() => review.decideItem('accept', item)}
                  onReject={() => review.decideItem('reject', item)}
                />
              )
            })}
          </ul>
        )}
        {filter === 'comment' &&
        (rows.length > 0 || comments.deletedComments.length > 0) ? (
          <Button
            variant="ghost"
            size="sm"
            className="srp-control self-start"
            onClick={() => setShowDeleted((shown) => !shown)}
          >
            {showDeleted ? 'Active comments' : 'Deleted comments'}
          </Button>
        ) : null}
      </div>
      <div className="scribo-review-mobile-nav">
        <Button
          variant="secondary"
          size="md"
          className="srp-control"
          disabled={!canPrevious}
          onClick={() => onStep(-1)}
        >
          Previous
        </Button>
        <span className="text-caption text-subtle">
          {visible.length === 0
            ? '0 of 0'
            : `${String(currentPosition + 1)} of ${String(visible.length)}`}
        </span>
        <Button
          variant="secondary"
          size="md"
          className="srp-control"
          disabled={!canNext}
          onClick={() => onStep(1)}
        >
          Next
        </Button>
      </div>
    </aside>
  )
}

function ChangeSentence({ segments }: { segments: ChangeTextSegment[] }) {
  if (segments.length === 0)
    return <span className="text-muted">Paragraph break</span>
  return (
    <>
      {segments.map((segment, index) =>
        segment.kind === 'same' ? (
          <span key={index}>{segment.text}</span>
        ) : segment.kind === 'deleted' ? (
          <del key={index} className={REMOVED}>
            {segment.text}
          </del>
        ) : (
          <ins key={index} className={ADDED}>
            {segment.text}
          </ins>
        ),
      )}
    </>
  )
}

function ChangeCard({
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
  return (
    <li
      className={cn(
        'srp-card',
        active && 'srp-card-active',
        undecidable && 'srp-card-warning',
      )}
      aria-current={active ? 'true' : undefined}
      data-current={current ? 'true' : undefined}
    >
      <button
        type="button"
        className="srp-card-main"
        aria-label={active ? 'Current change' : 'Show this change'}
        onClick={onSelect}
      >
        <span className="srp-row-head">
          <span className="srp-author">{row.author}</span>
          <span className="srp-date">
            {row.date ? formatDateTime(row.date) : 'No date'}
          </span>
        </span>
        <span className="srp-kind">{row.label}</span>
        <span className="srp-sentence">
          <ChangeSentence segments={row.segments} />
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

export function CommentComposer({
  comments,
  quote,
  onClose,
}: {
  comments: WorkspaceCommentsPanelProps
  quote: string
  onClose: () => void
}) {
  const [body, setBody] = useState('')
  const target = comments.commentTarget
  const pending = comments.commentsPending
  return (
    <form
      className="srp-composer"
      onSubmit={async (event) => {
        event.preventDefault()
        if (!target || body.trim() === '' || pending) return
        if (await comments.onCreateComment(body.trim())) {
          setBody('')
          onClose()
        }
      }}
    >
      {quote ? <p className="srp-quote">On “{quote}”</p> : null}
      <Input
        label="New comment"
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder="Write a comment"
        disabled={!target || pending}
        className="srp-control"
      />
      <div className="srp-actions">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="srp-control"
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          className="srp-control"
          disabled={!target || body.trim() === '' || pending}
          loading={pending}
        >
          Post comment
        </Button>
      </div>
      {!target ? <p className="srp-reason">Select text to comment.</p> : null}
    </form>
  )
}

export function DeletedComments({
  comments,
}: {
  comments: WorkspaceCommentsPanelProps
}) {
  if (comments.deletedComments.length === 0)
    return (
      <p className="text-caption text-muted">
        No deleted comments you can restore.
      </p>
    )
  return (
    <div className="flex flex-col gap-3">
      {comments.deletedComments.map((entry) => (
        <div key={entry.id} className="srp-card">
          <p className="srp-author">{entry.authorName}</p>
          <p className="srp-comment-body">{entry.body}</p>
          <Button
            variant="secondary"
            size="sm"
            className="srp-control self-start"
            disabled={comments.commentsPending}
            onClick={() => comments.onRestoreComment(entry.id)}
          >
            Restore {entry.isReply ? 'reply' : 'thread'}
          </Button>
        </div>
      ))}
    </div>
  )
}
