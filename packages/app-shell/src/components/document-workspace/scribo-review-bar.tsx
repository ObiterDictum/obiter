import type { ReactNode } from 'react'
import { Button } from '@obiter/ui'
import { useShowRightSlotTab } from '../../right-slot-portal'
import { WorkspaceBanner } from './workspace-chrome'
import type { useScriboReview } from './use-scribo-review'

export function ScriboReviewBar({
  review,
  incomplete,
}: {
  review: ReturnType<typeof useScriboReview>
  incomplete: boolean
}) {
  const showTab = useShowRightSlotTab()
  const { changes, changesShown, commentTarget, selection } = review
  const count = changes.changes.length
  const canComment = Boolean(commentTarget && selection?.ranges.length)
  const hint = !changesShown
    ? incomplete
      ? 'Some changes to tables or paragraph breaks are still shown. Show changes to edit.'
      : 'Reading the final text. Show changes to edit.'
    : selection?.edited && selection.ranges.length
      ? 'Save your edits before commenting on this text.'
      : review.panelOpen && count > 0
        ? changes.unavailable
        : null
  return (
    <div className="flex shrink-0 flex-col gap-2 border-b border-line bg-surface px-3 py-1.5">
      <div
        role="group"
        aria-label="Document review"
        className="flex flex-wrap items-center gap-2"
      >
        <Toggle pressed={review.panelOpen} onClick={review.togglePanel}>
          Review changes ({count})
        </Toggle>
        <Toggle pressed={changesShown} onClick={review.toggleChanges}>
          Show changes
        </Toggle>
        <Button
          size="sm"
          variant="ghost"
          disabled={!showTab || !canComment}
          onClick={() => showTab?.('comments')}
        >
          Comment on selection
        </Button>
        <span role="status" className="text-caption text-muted">
          {hint}
        </span>
      </div>
      {review.notice ? (
        <WorkspaceBanner tone="info" body={review.notice} />
      ) : null}
      {review.undoDecision ? (
        <WorkspaceBanner
          tone={review.undoFailed ? 'danger' : 'info'}
          body={
            review.undoFailed
              ? 'The decision could not be undone. Try again, or restore the earlier version from History.'
              : 'Decision saved as a new version.'
          }
        >
          <Button
            size="sm"
            variant="secondary"
            disabled={review.pending}
            onClick={review.undoDecision}
          >
            Undo decision
          </Button>
        </WorkspaceBanner>
      ) : null}
    </div>
  )
}

function Toggle({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Button
      size="sm"
      variant={pressed ? 'secondary' : 'ghost'}
      aria-pressed={pressed}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}
