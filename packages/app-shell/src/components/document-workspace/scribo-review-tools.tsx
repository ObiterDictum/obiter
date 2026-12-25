import type { ReactNode } from 'react'
import { Button } from '@obiter/ui'

export function scriboReviewTools({
  changesShown,
  onToggleChanges,
  commentReason,
  onAddComment,
  canPrevious,
  canNext,
  onStep,
  bulkReason,
  pending,
  onDecideAll,
}: {
  changesShown: boolean
  onToggleChanges: () => void
  commentReason: string | undefined
  onAddComment: () => void
  canPrevious: boolean
  canNext: boolean
  onStep: (direction: -1 | 1) => void
  bulkReason: string | undefined
  pending: boolean
  onDecideAll: (action: 'accept' | 'reject') => void
}): readonly ReactNode[] {
  return [
    <Button
      key="show"
      size="sm"
      variant={changesShown ? 'secondary' : 'ghost'}
      className="srp-control"
      aria-pressed={changesShown}
      onClick={onToggleChanges}
    >
      Show changes
    </Button>,
    <Button
      key="comment"
      size="sm"
      variant="ghost"
      className="srp-control"
      disabled={Boolean(commentReason)}
      title={commentReason}
      onClick={onAddComment}
    >
      Add comment
    </Button>,
    <span key="nav" className="srp-toolbar-group srp-toolbar-nav">
      <span className="srp-tool-divider" aria-hidden />
      <Button
        size="sm"
        variant="ghost"
        className="srp-control"
        disabled={!canPrevious}
        onClick={() => onStep(-1)}
      >
        Previous
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="srp-control"
        disabled={!canNext}
        onClick={() => onStep(1)}
      >
        Next
      </Button>
    </span>,
    <span key="all" className="srp-toolbar-group">
      <span className="srp-tool-divider" aria-hidden />
      <Button
        size="sm"
        variant="ghost"
        className="srp-control"
        disabled={Boolean(bulkReason) || pending}
        title={bulkReason}
        onClick={() => onDecideAll('accept')}
      >
        Accept all
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="srp-control"
        disabled={Boolean(bulkReason) || pending}
        title={bulkReason}
        onClick={() => onDecideAll('reject')}
      >
        Reject all
      </Button>
    </span>,
  ]
}
