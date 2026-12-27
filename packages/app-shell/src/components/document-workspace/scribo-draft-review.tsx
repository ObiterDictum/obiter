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
  reviewUnsentEdits,
  type ParkedDraftReview,
  type ParkedEdit,
} from '../../document-parked-draft'
import { emptyDraftState } from '../../document-draft-state'
import { hasDraftState } from '../../document-save-slots'
import { editableParagraphs } from '../../document-model-text'
import { formatDateTime } from '../../format'
import type { RecoverableDraft } from '../../document-draft-store'
import { DraftOwnText } from './draft-own-text'
import { wordDiff } from './scribo-draft-diff'
import { SAVE_UNCONFIRMED, type useScriboDrafts } from './use-scribo-drafts'

const REMOVED =
  'mx-0.5 rounded-sm bg-danger-soft px-0.5 text-danger line-through'
const ADDED =
  'mx-0.5 rounded-sm bg-success-soft px-0.5 text-success no-underline'

export function ScriboDraftReview({
  drafts,
  item,
  documentId,
  disabled,
  open,
  onOpenChange,
}: {
  drafts: ReturnType<typeof useScriboDrafts>
  item: RecoverableDraft
  documentId: string
  disabled: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [confirm, setConfirm] = useState(false)
  const same = item.baseVersionId === drafts.base.versionId
  const earlier = useDocumentModel(documentId, {
    versionId: item.baseVersionId,
    enabled: open && !same,
  })
  const base = same ? drafts.base.model : earlier.data?.model
  const draft = open ? drafts.read(item.draftId) : undefined
  const state = draft?.state
  const sent = same ? undefined : draft?.held[0]
  const unconfirmed = sent?.id === SAVE_UNCONFIRMED
  const review =
    state && base
      ? sent
        ? reviewUnsentEdits(
            base,
            unconfirmed && hasDraftState(state)
              ? emptyDraftState()
              : sent.state,
            state,
          )
        : reviewParkedDraftEdits(
            base,
            drafts.base.model,
            state,
            0,
            drafts.active?.state ?? emptyDraftState(),
          )
      : undefined
  const unavailable = state !== undefined && !base && earlier.isError
  const paragraphNumbers = new Map(
    (base ? editableParagraphs(base) : []).map((paragraph, index) => [
      paragraph.id,
      index + 1,
    ]),
  )
  const summary = review
    ? reviewSummary(review, same) +
      (unconfirmed
        ? ' Some may already be saved, so check before copying.'
        : '')
    : earlier.isLoading
      ? 'Loading the earlier version…'
      : 'This draft could not be opened safely. Try reopening the document.'
  const actionLabel =
    review && !same
      ? review.appliableCount > 0
        ? `Add ${count(review.appliableCount, 'edit')}`
        : 'Nothing to add'
      : 'Restore draft'
  function reapply() {
    if (!review || !state) return
    drafts.restore(
      same
        ? state
        : { ...emptyDraftState(), ...appliableParkedEdits(review.edits) },
      item.draftId,
      same || (!review.otherCount && !review.changedCount),
    )
    onOpenChange(false)
  }
  return (
    <section className="flex min-h-0 max-h-[min(22rem,45dvh)] flex-col overflow-hidden rounded-lg border border-line bg-surface text-ink">
      <header className="flex shrink-0 items-start justify-between gap-3 px-4 pt-3 pb-2.5">
        <div className="min-w-0">
          <h2 className="text-item text-ink">
            Unsaved draft from {formatDateTime(item.updatedAt)}
          </h2>
          {open && !unavailable ? (
            <p className="mt-0.5 text-meta text-muted">{summary}</p>
          ) : null}
        </div>
        <Button
          size="sm"
          variant="ghost"
          className="-mr-2 -mt-1 shrink-0 px-2 text-meta"
          aria-expanded={open}
          onClick={() => {
            setConfirm(false)
            onOpenChange(!open)
          }}
        >
          {open ? 'Close' : 'Review draft'}
        </Button>
      </header>
      {open ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {review && review.edits.length > 0 ? (
            <ul className="min-h-0 flex-1 overflow-y-auto border-t border-line">
              {review.edits.map((edit) => (
                <li
                  key={edit.key}
                  className="grid grid-cols-1 gap-0.5 border-b border-line px-4 py-2.5 last:border-b-0 sm:grid-cols-[104px_1fr] sm:gap-4"
                >
                  <span className="text-meta text-muted">
                    {editLabel(edit, paragraphNumbers)}
                  </span>
                  <span className="text-body text-ink">
                    <EditText edit={edit} />
                    {edit.status === 'changed' ? (
                      <span className="mt-1 block text-meta text-warning">
                        This paragraph has changed since your draft. Copy this
                        edit by hand.
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : review ? (
            <p className="min-h-0 flex-1 overflow-y-auto border-t border-line px-4 py-3 text-body text-muted">
              {review.otherCount > 0
                ? 'This draft only contains formatting or structural changes.'
                : 'This draft has no text edits.'}
            </p>
          ) : unavailable ? (
            <div className="flex min-h-0 flex-1 flex-col border-t border-line px-4 py-3">
              <DraftOwnText states={[state]} />
            </div>
          ) : null}
          <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line px-4 py-3">
            <div className="mr-auto flex flex-wrap items-center gap-2">
              {review && !same && base && state && review.otherCount > 0 ? (
                <Dialog>
                  <DialogTrigger
                    render={
                      <Button size="md" variant="secondary">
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
              {review && drafts.active ? (
                <p className="text-meta text-muted">
                  Save your current edits before restoring another draft.
                </p>
              ) : null}
            </div>
            <div className="ms-auto flex flex-wrap items-center gap-2">
              <Button
                size="md"
                variant="secondary"
                disabled={disabled}
                onClick={() =>
                  confirm ? drafts.discard(item.draftId) : setConfirm(true)
                }
              >
                {confirm ? 'Confirm discard' : 'Discard draft'}
              </Button>
              {review ? (
                <Button
                  size="md"
                  disabled={
                    disabled ||
                    Boolean(drafts.active) ||
                    (!same && !review.appliableCount)
                  }
                  onClick={reapply}
                >
                  {actionLabel}
                </Button>
              ) : null}
            </div>
          </footer>
        </div>
      ) : null}
    </section>
  )
}

function editLabel(edit: ParkedEdit, paragraphNumbers: Map<string, number>) {
  const number = paragraphNumbers.get(edit.paragraphId)
  if (number === undefined)
    return (
      edit.paragraphLabel ||
      (edit.kind === 'insert' ? 'New paragraph' : 'Paragraph')
    )
  return edit.kind === 'insert'
    ? `After paragraph ${String(number)}`
    : `Paragraph ${String(number)}`
}

function count(value: number, one: string, many = `${one}s`) {
  return `${String(value)} ${value === 1 ? one : many}`
}

function reviewSummary(review: ParkedDraftReview, same: boolean) {
  const total = review.edits.length
  const other = review.otherCount
  if (total === 0) {
    return other > 0
      ? `${count(other, 'formatting or structural change')}.`
      : 'This draft has no edits.'
  }
  const edits = count(total, 'edit')
  if (same) {
    const otherNote =
      other > 0 ? ` ${count(other, 'other change')} also restored.` : ''
    return `${edits}. Restore this draft to continue where you left off.${otherNote}`
  }
  const clauses: string[] = []
  if (review.appliableCount > 0)
    clauses.push(
      `${String(review.appliableCount)} can be added to the latest version`,
    )
  if (review.changedCount > 0)
    clauses.push(
      `${count(review.changedCount, 'needs', 'need')} copying by hand`,
    )
  const otherNote =
    other > 0
      ? ` ${count(other, "formatting or layout change isn't", "formatting or layout changes aren't")} shown. View the original draft.`
      : ''
  return `${edits}. ${clauses.join('; ')}.${otherNote}`
}

function EditText({ edit }: { edit: ParkedEdit }) {
  if (edit.kind === 'delete')
    return <del className={REMOVED}>{edit.oldText}</del>
  if (edit.kind === 'insert') return <ins className={ADDED}>{edit.newText}</ins>
  return (
    <>
      {wordDiff(edit.oldText, edit.newText).map((run, index) => {
        if (run.kind === 'same') return run.text
        const [, leading, trimmed, trailing] =
          /^(\s*)(.*?)(\s*)$/su.exec(run.text) ?? []
        if (!trimmed) return run.text
        return (
          <span key={index}>
            {leading}
            {run.kind === 'removed' ? (
              <del className={REMOVED}>{trimmed}</del>
            ) : (
              <ins className={ADDED}>{trimmed}</ins>
            )}
            {trailing}
          </span>
        )
      })}
    </>
  )
}
