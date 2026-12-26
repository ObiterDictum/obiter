import type { DocumentReviewToolbar } from './ribbon-types'
import type { DecisionAction } from './change-decisions'
import type { ChangeReview } from './use-change-review'

function reviewAction(review: ChangeReview, action: DecisionAction) {
  return {
    bulkUnavailable: review.bulkUnavailable(action),
    targetUnavailable: review.targetUnavailable(action),
    supportedOnly: review.undecidableCount(action) > 0,
  }
}

export function changeReviewToolbar(
  review: ChangeReview,
): DocumentReviewToolbar {
  return {
    unavailable: review.unavailable ?? undefined,
    accept: reviewAction(review, 'accept'),
    reject: reviewAction(review, 'reject'),
    canPrevious: review.canPrevious,
    canNext: review.canNext,
    onPreviousChange: review.goToPrevious,
    onNextChange: review.goToNext,
    onAcceptChange: () => review.decideCurrent('accept'),
    onRejectChange: () => review.decideCurrent('reject'),
    onAcceptAll: () => review.requestBulkDecision('accept'),
    onRejectAll: () => review.requestBulkDecision('reject'),
  }
}
