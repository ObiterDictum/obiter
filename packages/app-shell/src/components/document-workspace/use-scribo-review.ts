import { useRef, useState } from 'react'
import type { EditorSelection, ScriboEditorHandle } from '@scribo/react'
import type {
  DocumentChangeWire,
  DocumentCommentAnchor,
  DocumentModelResponse,
} from '@obiter/contracts'
import type { DraftState } from '../../document-draft-state'
import {
  editableParagraph,
  paragraphPlainText,
  paragraphRunStart,
  textDiff,
} from '../../document-model-text'
import {
  useRestoreDocumentVersion,
  useTrackedChangeDecision,
} from '../../document-workspace-api'
import { useChangeReview } from './use-change-review'
import {
  itemChangeIds,
  itemLead,
  reviewItems,
  type ReviewItem,
} from './review-items'

const WHOLE_PARAGRAPH = Number.MAX_SAFE_INTEGER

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
  onSaved: (versionNumber: number) => void
  reload: () => void
  canEdit?: boolean
}) {
  const { model, versionId, versionNumber } = base
  const editor = useRef<ScriboEditorHandle>(null)
  const [selection, setSelection] = useState<EditorSelection | null>(null)
  const [changesShown, setChangesShown] = useState(true)
  const [panelOpen, setPanelOpen] = useState(true)
  const [notice, setNotice] = useState<string | null>(null)
  const [decided, setDecided] = useState<{ from: string; saved: number }>()
  const decision = useTrackedChangeDecision(documentId, matterId)
  const restore = useRestoreDocumentVersion(documentId, matterId)

  function reveal(
    paragraphId: string,
    from = 0,
    to = from,
    endParagraphId?: string,
    endOffset?: number,
  ) {
    setChangesShown(true)
    const shown =
      editor.current?.reveal({
        paragraphId,
        from,
        to,
        ...(endParagraphId && endParagraphId !== paragraphId
          ? { endParagraphId, endOffset }
          : {}),
      }) ?? false
    setNotice(shown ? null : 'This text is no longer in the document.')
  }

  function currentOffset(paragraphId: string, offset: number) {
    const paragraph = editableParagraph(model, paragraphId)
    if (!paragraph || !state) return offset
    const before = paragraphPlainText(paragraph)
    const after = paragraphPlainText(
      {
        ...paragraph,
        runs: [...paragraph.runs, ...(state.extraRuns[paragraphId] ?? [])],
      },
      state.drafts,
    )
    const { from, to, insert } = textDiff(before, after)
    if (offset <= from) return offset
    return offset >= to
      ? offset + after.length - before.length
      : Math.min(offset, from + insert.length)
  }

  function revealAnchor(anchor: DocumentCommentAnchor) {
    const { paragraphId, endParagraphId = paragraphId } = anchor
    const from = currentOffset(paragraphId, anchor.startOffset)
    if (endParagraphId === paragraphId) {
      reveal(paragraphId, from, currentOffset(paragraphId, anchor.endOffset))
      return
    }
    reveal(
      paragraphId,
      from,
      from,
      endParagraphId,
      currentOffset(endParagraphId, anchor.endOffset),
    )
  }

  function revealChange(change: DocumentChangeWire) {
    const { paragraphId, runId } = change
    if (!paragraphId) return
    if (change.inlinePosition) {
      requestAnimationFrame(() =>
        document
          .querySelector(`[data-inline-change="${CSS.escape(change.id)}"]`)
          ?.scrollIntoView({ block: 'center' }),
      )
      return
    }
    const paragraph = editableParagraph(model, paragraphId)
    const run = paragraph?.runs.find(({ id }) => id === runId)
    if (!paragraph || !run) return reveal(paragraphId, 0, WHOLE_PARAGRAPH)
    const from = paragraphRunStart(paragraph, run.id, state?.drafts)
    reveal(paragraphId, from, from + (state?.drafts[run.id] ?? run.text).length)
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
      resetHistoryAfterDecision: (_versionId, saved) => {
        restore.reset()
        setDecided({ from: versionId, saved })
        onSaved(saved)
      },
    },
    save: {
      saveState: { status },
      editsPending: status === 'unsaved',
      markStale: reload,
    },
    caret: {
      editingKind: 'document',
      selectParagraph: reveal,
      openEditingStory: (_kind, paragraphId, offset) => {
        if (paragraphId) reveal(paragraphId, offset)
      },
      closeEditingStory: () => undefined,
      selectedParagraphId: selection?.caret.paragraphId ?? null,
    },
    onSaved: () => undefined,
    onNotice: setNotice,
    canEdit,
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

  const selectChangeById = (changeId: string) => {
    const item = reviewItems(model.changes).find((candidate) =>
      itemChangeIds(candidate).includes(changeId),
    )
    if (item) {
      selectItem(item)
      return
    }
    const index = model.changes.findIndex((change) => change.id === changeId)
    if (index >= 0) goTo(index)
  }

  const goToAdjacentChange = (fromId: string, direction: -1 | 1) => {
    const items = reviewItems(model.changes)
    const index = items.findIndex((item) =>
      itemChangeIds(item).includes(fromId),
    )
    if (index < 0) return
    const next = items[index + direction]
    if (next) selectItem(next)
  }

  return {
    editor,
    changes: {
      ...changes,
      goTo,
      selectItem,
      selectChangeById,
      goToAdjacentChange,
      decideCurrent: (action: 'accept' | 'reject') => {
        if (changes.activeItem) changes.decideItem(action, changes.activeItem)
      },
      goToNext: () => goTo(changes.activeIndex + 1),
      goToPrevious: () => goTo(changes.activeIndex - 1),
      unavailable: restore.isPending
        ? 'The decision is being undone.'
        : changes.unavailable,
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
    openPanel: () => {
      setChangesShown(true)
      setPanelOpen(true)
    },
    closePanel: () => setPanelOpen(false),
    togglePanel: () => {
      setChangesShown(true)
      setPanelOpen((open) => !open)
    },
    notice,
    pending: decision.isPending || restore.isPending,
    undoFailed: restore.isError,
    undoDecision:
      decided?.saved === versionNumber && status === 'saved'
        ? () =>
            restore.mutate(
              { versionId: decided.from, expectedCurrentVersionId: versionId },
              { onSuccess: (saved) => onSaved(saved.versionNumber) },
            )
        : undefined,
  }
}
