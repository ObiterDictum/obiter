import { useState } from 'react'
import type { EditorSelection } from '@scribo/react'
import type {
  DocumentChangeWire,
  DocumentCommentAnchor,
  DocumentModelResponse,
} from '@obiter/contracts'
import type { DraftState } from '../../document-draft-state'
import {
  useRestoreDocumentVersion,
  useTrackedChangeDecision,
} from '../../document-workspace-api'
import type { DecisionAction } from './change-decisions'
import { useChangeReview } from './use-change-review'
import { itemLead, type ReviewItem } from './review-items'
import type { ScriboReviewFilter } from './scribo-review-model'

export function selectionAnchor(
  selection: EditorSelection | null,
): DocumentCommentAnchor | null {
  if (!selection || selection.edited) return null
  const { caret, ranges } = selection
  const start = ranges[0]
  const end = ranges.at(-1)
  if (!start || !end)
    return {
      paragraphId: caret.paragraphId,
      startOffset: caret.offset,
      endOffset: caret.offset,
    }
  return {
    paragraphId: start.paragraphId,
    startOffset: start.from,
    ...(end.paragraphId === start.paragraphId
      ? {}
      : { endParagraphId: end.paragraphId }),
    endOffset: end.to,
  }
}

export function useScriboReview({
  documentId,
  matterId,
  base,
  state,
  status,
  onSaved,
  reload,
  canEdit = true,
}: {
  documentId: string
  matterId: string
  base: DocumentModelResponse
  state: DraftState | undefined
  status: 'saved' | 'unsaved' | 'saving' | 'stale' | 'failed'
  onSaved: (saved: { versionId: string; versionNumber: number }) => void
  reload: () => void
  canEdit?: boolean
}) {
  const { model, versionId, versionNumber } = base
  const [selection, setSelection] = useState<EditorSelection | null>(null)
  const [changesShown, setChangesShown] = useState(true)
  const [panelOpen, setPanelOpen] = useState(true)
  const [filter, setFilter] = useState<ScriboReviewFilter>('all')
  const [notice, setNotice] = useState<string | null>(null)
  const [decided, setDecided] = useState<{ from: string; saved: number }>()
  const decision = useTrackedChangeDecision(documentId, matterId)
  const restore = useRestoreDocumentVersion(documentId, matterId)

  function scrollTo(selector: string) {
    setChangesShown(true)
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(selector)
        ?.scrollIntoView({ block: 'center' })
    })
  }

  function revealAnchor(anchor: DocumentCommentAnchor) {
    scrollTo(`[data-paragraph-id="${CSS.escape(anchor.paragraphId)}"]`)
  }

  function revealChange(change: DocumentChangeWire) {
    if (!change.paragraphId) return
    scrollTo(
      change.inlinePosition
        ? `[data-inline-change="${CSS.escape(change.id)}"]`
        : `[data-paragraph-id="${CSS.escape(change.paragraphId)}"]`,
    )
  }

  const changes = useChangeReview({
    documentId,
    model,
    changes: model.changes,
    baseVersionId: versionId,
    trackChanges: model.trackRevisions,
    decision,
    drafts: {
      drafts: state?.drafts ?? {},
      resetHistoryAfterDecision: (savedId, saved) => {
        restore.reset()
        setDecided({ from: versionId, saved })
        onSaved({ versionId: savedId, versionNumber: saved })
      },
    },
    save: {
      saveState: { status },
      editsPending: status === 'unsaved',
      markStale: reload,
    },
    caret: {
      editingKind: 'document',
      selectParagraph: (paragraphId) =>
        scrollTo(`[data-paragraph-id="${CSS.escape(paragraphId)}"]`),
      openEditingStory: (_kind, paragraphId) => {
        if (paragraphId)
          scrollTo(`[data-paragraph-id="${CSS.escape(paragraphId)}"]`)
      },
      closeEditingStory: () => undefined,
      selectedParagraphId: selection?.caret.paragraphId ?? null,
    },
    onSaved: () => undefined,
    onNotice: setNotice,
    canEdit,
    keepsTyping: true,
  })

  const goTo = (index: number) => {
    changes.goTo(index)
    const change = model.changes[index]
    if (change) revealChange(change)
  }

  const selectItem = (item: ReviewItem) => {
    const leadId = itemLead(item).id
    const index = model.changes.findIndex((change) => change.id === leadId)
    if (index >= 0) goTo(index)
  }

  const unavailable = restore.isPending
    ? 'The decision is being undone.'
    : changes.unavailable

  return {
    changes: {
      ...changes,
      selectItem,
      unavailable,
      bulkUnavailable: (action: DecisionAction) =>
        changes.bulkUnavailable(action) ?? unavailable ?? undefined,
    },
    onSelectionChange: setSelection,
    selection,
    commentTarget:
      canEdit && changesShown && (status === 'saved' || status === 'unsaved')
        ? selectionAnchor(selection)
        : null,
    revealAnchor,
    changesShown,
    toggleChanges: () => setChangesShown((shown) => !shown),
    panelOpen,
    filter,
    setFilter,
    openPanel: (show?: ScriboReviewFilter) => {
      if (show) setFilter(show)
      setChangesShown(true)
      setPanelOpen(true)
    },
    revealInPanel: (kind: 'change' | 'comment') => {
      setFilter((shown) => (shown === kind ? shown : 'all'))
      setChangesShown(true)
      setPanelOpen(true)
    },
    closePanel: () => setPanelOpen(false),
    notices: [changes.notice, notice].filter((message) => message !== null),
    pending: decision.isPending || restore.isPending,
    undoFailed: restore.isError,
    undoDecision:
      decided?.saved === versionNumber && status === 'saved'
        ? () =>
            restore.mutate(
              { versionId: decided.from, expectedCurrentVersionId: versionId },
              { onSuccess: onSaved },
            )
        : undefined,
  }
}
