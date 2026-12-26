import { useEffect, useRef, useState } from 'react'
import { Button, EmptyState, Input } from '@obiter/ui'
import { X } from '@obiter/ui/icons'
import { SHELL_STORAGE_KEY } from '../../shell-preferences'
import { DeleteCommentDialog, type DeletingComment } from './comment-deletion'
import { ReplyBody } from './comment-replies'
import { ReviewCommentCard } from './comment-card'
import { ChangeCard } from './scribo-review-change-card'
import { itemDecidable, itemLead } from './review-items'
import {
  type ScriboReviewFilter,
  type ScriboReviewRow,
} from './scribo-review-model'
import type { ChangeReview } from './use-change-review'
import type { WorkspaceCommentsPanelProps } from './use-workspace-comments'

const PANEL_MIN = 240
const PANEL_MAX = 460
const PANEL_DEFAULT = 288

function clampWidth(value: number, layoutWidth = 0) {
  const max =
    layoutWidth > 0
      ? Math.max(PANEL_MIN, Math.min(PANEL_MAX, layoutWidth - 360))
      : PANEL_MAX
  return Math.max(PANEL_MIN, Math.min(max, Math.round(value)))
}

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
  const [deletingOrphan, setDeletingOrphan] = useState<DeletingComment | null>(
    null,
  )
  const panelRef = useRef<HTMLElement>(null)
  const [width, setWidth] = useState(PANEL_DEFAULT)
  const currentPosition = Math.max(
    visible.findIndex((row) => row.rowId === currentRowId),
    0,
  )
  const blocked = review.pending || Boolean(review.unavailable) || !canEdit

  useEffect(() => {
    try {
      const stored = Number(
        window.localStorage.getItem(SHELL_STORAGE_KEY.reviewPanelWidth),
      )
      if (Number.isFinite(stored) && stored > 0) setWidth(clampWidth(stored))
    } catch {
      return
    }
  }, [])

  useEffect(() => {
    panelRef.current?.style.setProperty(
      '--srp-panel-width',
      `${String(width)}px`,
    )
  }, [width])

  const applyWidth = (value: number) => {
    const layout = panelRef.current?.parentElement
    const layoutWidth = layout?.getBoundingClientRect().width ?? 0
    const next = clampWidth(value, layoutWidth)
    setWidth(next)
    try {
      window.localStorage.setItem(
        SHELL_STORAGE_KEY.reviewPanelWidth,
        String(next),
      )
    } catch {
      return
    }
  }

  const layout = () => panelRef.current?.parentElement

  return (
    <aside
      ref={panelRef}
      className="scribo-review-panel flex min-h-0 shrink-0 flex-col bg-surface text-ink"
      aria-label="Changes and comments"
      data-review-panel
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize changes and comments panel"
        aria-valuenow={width}
        aria-valuemin={PANEL_MIN}
        aria-valuemax={PANEL_MAX}
        tabIndex={0}
        className="srp-resizer"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onDoubleClick={() => applyWidth(PANEL_DEFAULT)}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
          const parent = layout()
          if (!parent) return
          const rect = parent.getBoundingClientRect()
          applyWidth(rect.right - event.clientX)
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') {
            event.preventDefault()
            applyWidth(width + 16)
          } else if (event.key === 'ArrowRight') {
            event.preventDefault()
            applyWidth(width - 16)
          } else if (event.key === 'Home') {
            event.preventDefault()
            applyWidth(PANEL_MIN)
          } else if (event.key === 'End') {
            event.preventDefault()
            applyWidth(PANEL_MAX)
          }
        }}
      />
      <header className="scribo-review-panel-header">
        <h2 className="srp-title">Changes and comments</h2>
        <Button
          variant="ghost"
          size="sm"
          className="srp-control srp-close"
          aria-label="Close Changes and comments"
          onClick={onClose}
        >
          <X size={16} aria-hidden />
        </Button>
      </header>
      <div
        className="scribo-review-filters"
        role="group"
        aria-label="Filter changes and comments"
      >
        {(
          [
            { value: 'all', label: 'All', count: counts.all },
            { value: 'change', label: 'Changes', count: counts.changes },
            { value: 'comment', label: 'Comments', count: counts.comments },
          ] as const
        ).map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={filter === option.value}
            aria-label={`${option.label} ${String(option.count)}`}
            onClick={() => {
              onFilterChange(option.value)
              setShowDeleted(false)
            }}
          >
            <span>{option.label}</span>
            <small>{option.count}</small>
          </button>
        ))}
      </div>
      <div className="scribo-review-body">
        {notice ? (
          <p className="srp-reason" role="status">
            {notice}
          </p>
        ) : null}
        {review.error ? (
          <p className="srp-error" role="alert">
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
          <p className="srp-error" role="alert">
            {comments.commentsError}
          </p>
        ) : null}
        {commentsLoadError ? (
          <p className="srp-error" role="alert">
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
          <p className="srp-reason">No items match this filter.</p>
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
                    heading={
                      row.clause
                        ? `Clause ${row.clause}`
                        : row.imported
                          ? 'Imported comment'
                          : 'Comment'
                    }
                    note={
                      row.lostAnchor ? 'anchor no longer resolves' : undefined
                    }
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
        {comments.orphanedReplies.length > 0 && filter !== 'change' ? (
          <section className="scribo-review-orphans">
            <h3 className="srp-kind">
              Replies to comments no longer in this file
            </h3>
            <ul className="scribo-review-orphan-list">
              {comments.orphanedReplies.map((reply) => (
                <li key={reply.id} className="srp-orphan">
                  <ReplyBody reply={reply} />
                  {comments.deletableCommentIds.includes(reply.id) ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="srp-control self-start"
                      disabled={comments.commentsPending}
                      onClick={() =>
                        setDeletingOrphan({
                          id: reply.id,
                          body: reply.body,
                          thread: false,
                        })
                      }
                    >
                      Delete reply
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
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
        <span className="srp-position">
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
      <DeleteCommentDialog
        deleting={deletingOrphan}
        pending={comments.commentsPending}
        onCancel={() => setDeletingOrphan(null)}
        onConfirm={(id) => comments.onDeleteComment(id)}
      />
    </aside>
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
    return <p className="srp-reason">No deleted comments you can restore.</p>
  return (
    <div className="scribo-review-list">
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
