import { useState } from 'react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogCloseButton,
  DialogTrigger,
} from '@obiter/ui'
import { ScriboEditor } from '@scribo/react'
import { useDocumentModel } from '../../document-workspace-api'
import {
  appliableParkedEdits,
  reviewParkedDraftEdits,
} from '../../document-parked-draft'
import { emptyDraftState } from '../../document-draft-state'
import type { RecoverableDraft } from '../../document-draft-store'
import type { useScriboDrafts } from './use-scribo-drafts'

export function ScriboDraftReview({
  drafts,
  item,
  documentId,
  disabled,
}: {
  drafts: ReturnType<typeof useScriboDrafts>
  item: RecoverableDraft
  documentId: string
  disabled: boolean
}) {
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const same = item.baseVersionId === drafts.base.versionId
  const earlier = useDocumentModel(documentId, {
    versionId: item.baseVersionId,
    enabled: open && !same,
  })
  const base = same ? drafts.base.model : earlier.data?.model
  const state = open ? drafts.read(item.draftId) : undefined
  const review =
    state && base
      ? reviewParkedDraftEdits(
          base,
          drafts.base.model,
          state,
          0,
          drafts.active?.state ?? emptyDraftState(),
        )
      : undefined
  function reapply() {
    if (!review || !state) return
    drafts.restore(
      same
        ? state
        : { ...emptyDraftState(), ...appliableParkedEdits(review.edits) },
      item.draftId,
      same || (!review.otherCount && !review.changedCount),
    )
    setOpen(false)
  }
  return (
    <div className="max-h-56 overflow-auto border-b border-line p-2 text-sm">
      <Button
        size="sm"
        variant="secondary"
        aria-expanded={open}
        onClick={() => {
          setConfirm(false)
          setOpen(!open)
        }}
      >
        {open ? 'Close review' : 'Review unsaved changes'} ·{' '}
        {new Date(item.updatedAt).toLocaleString()}
      </Button>
      {open ? (
        <div>
          {!review ? (
            <p>
              {earlier.isLoading
                ? 'Loading the earlier version…'
                : 'This draft could not be opened safely. Try reopening the document.'}
            </p>
          ) : (
            <>
              <p>
                Only unchanged text can be reapplied automatically. Copy
                conflicting edits into the latest version by hand.
              </p>
              {review.edits.map((edit) => (
                <p key={edit.key}>
                  {edit.paragraphLabel} · {edit.oldText} → {edit.newText}{' '}
                  {edit.status === 'changed' ? '(changed in the document)' : ''}
                </p>
              ))}
              {!same && base && state && review.otherCount > 0 ? (
                <Dialog>
                  <DialogTrigger
                    render={
                      <Button size="sm" variant="secondary">
                        View original draft
                      </Button>
                    }
                  />
                  <DialogContent className="max-w-[90vw]">
                    <DialogCloseButton />
                    <DialogTitle>Original draft</DialogTitle>
                    <DialogDescription>
                      Review formatting and other edits on the earlier version.
                      Repeat the ones you want on the latest version.
                    </DialogDescription>
                    <div className="flex h-[60vh] flex-col overflow-auto">
                      <ScriboEditor
                        model={base}
                        initialDraft={{ editor: state, format: state.format }}
                        readOnly
                        showTitle={false}
                        title="Original draft"
                      />
                    </div>
                  </DialogContent>
                </Dialog>
              ) : null}
              {review.otherCount ? (
                <p>
                  {review.otherCount} formatting or structural edits.{' '}
                  {same
                    ? 'Restore the draft to see them.'
                    : 'Check the original draft and repeat them manually.'}
                </p>
              ) : null}
              <Button
                size="sm"
                disabled={
                  disabled ||
                  Boolean(drafts.active) ||
                  (!same && !review.appliableCount)
                }
                onClick={reapply}
              >
                {same ? 'Restore draft' : 'Reapply unchanged edits'}
              </Button>
              {drafts.active ? (
                <p>Save your current edits before restoring another draft.</p>
              ) : null}
            </>
          )}
          <Button
            size="sm"
            variant="secondary"
            disabled={disabled}
            onClick={() =>
              confirm ? drafts.discard(item.draftId) : setConfirm(true)
            }
          >
            {confirm ? 'Confirm discard' : 'Discard draft'}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
