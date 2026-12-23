import { useEffect, useState } from 'react'
import { Button } from '@obiter/ui'
import { X } from '@obiter/ui/icons'

export const REVIEW_PRINT_NOTICE =
  'Printing is disabled on the redaction review screen so unredacted text is not printed by accident. Finalise the redaction and use Print PDF on the disclosure copy instead.'

function isActiveReviewRun(
  run: { status: string } | undefined,
  hasText: boolean,
): boolean {
  return (
    run !== undefined &&
    run.status !== 'detecting' &&
    run.status !== 'pending' &&
    run.status !== 'failed' &&
    run.status !== 'finalized' &&
    hasText
  )
}

export function useReviewPrintGuard(
  run: { status: string } | undefined,
  hasText: boolean,
) {
  const enabled = isActiveReviewRun(run, hasText)
  const [noticeCount, setNoticeCount] = useState(0)

  useEffect(() => {
    if (!enabled) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.altKey || event.shiftKey) return
      if (!event.ctrlKey && !event.metaKey) return
      if (event.key.toLowerCase() !== 'p') return
      event.preventDefault()
      setNoticeCount((count) => count + 1)
    }
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () =>
      window.removeEventListener('keydown', onKeyDown, { capture: true })
  }, [enabled])

  return {
    noticeVisible: enabled && noticeCount > 0,
    dismissNotice: () => setNoticeCount(0),
  }
}

export function ReviewPrintNotice({
  blockedVisible,
  onDismiss,
}: {
  blockedVisible: boolean
  onDismiss: () => void
}) {
  return (
    <>
      <div data-redact-print-notice className="hidden">
        <p className="font-medium">Printing unavailable</p>
        <p className="mt-2">{REVIEW_PRINT_NOTICE}</p>
      </div>
      {blockedVisible ? (
        <div
          role="status"
          aria-live="polite"
          className="flex shrink-0 items-center justify-between gap-4 border-b border-line bg-warning-soft px-12 py-2.5 text-meta text-ink @max-pane:px-8"
        >
          <p>{REVIEW_PRINT_NOTICE}</p>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Dismiss print notice"
            onClick={onDismiss}
            iconStart={<X size={14} aria-hidden="true" />}
          />
        </div>
      ) : null}
    </>
  )
}
