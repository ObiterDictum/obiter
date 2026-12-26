import { useEffect, useRef, useState } from 'react'
import {
  TRACKED_DECISION_MAX_IDS,
  type DocumentChangeWire,
  type DocumentModelWire,
} from '@obiter/contracts'
import { ApiError } from '../../api'
import { rejectedShellParagraphIds } from '../../document-review'
import {
  editableParagraph,
  editableStoryOf,
  paragraphRunStart,
} from '../../document-model-text'
import type { useTrackedChangeDecision } from '../../document-workspace-api'
import {
  changesLeftForWord,
  decisionFailure,
  newChangesNotice,
  onlyInWord,
  refusedActions,
  undecidableReason,
  type DecisionAction,
} from './change-decisions'
import {
  itemChangeIds,
  itemDecisionIds,
  itemLead,
  reviewItems,
  type ReviewItem,
} from './review-items'
import type { SaveState } from './use-document-save'
import type { useEditingStory } from './use-editing-story'

type DecisionMutation = Pick<
  ReturnType<typeof useTrackedChangeDecision>,
  'isPending' | 'error' | 'data' | 'variables' | 'mutate'
>

export type ChangeReview = ReturnType<typeof useChangeReview>

function changeSignature(changes: readonly DocumentChangeWire[]) {
  return changes
    .map((change) => `${change.id}:${change.kind}:${change.text}`)
    .join('|')
}

export function useChangeReview({
  documentId,
  model,
  changes,
  baseVersionId,
  trackChanges,
  decision,
  drafts,
  save,
  caret,
  onSaved,
  onNotice,
  canEdit = true,
}: {
  documentId: string
  model: DocumentModelWire | undefined
  changes: readonly DocumentChangeWire[]
  baseVersionId: string
  trackChanges: boolean
  decision: DecisionMutation
  drafts: {
    drafts: Record<string, string>
    resetHistoryAfterDecision: (
      versionId: string,
      versionNumber: number,
    ) => void
  }
  save: {
    saveState: { status: SaveState['status'] }
    editsPending: boolean
    markStale: () => void
  }
  caret: {
    editingKind: ReturnType<typeof useEditingStory>['editingKind']
    selectParagraph: (paragraphId: string, offset?: number) => void
    openEditingStory: (
      kind: 'header' | 'footer' | 'footnotes',
      selectId?: string,
      offset?: number,
    ) => void
    closeEditingStory: () => void
    selectedParagraphId: string | null
  }
  onSaved: (versionId: string) => void
  onNotice: (message: string) => void
  canEdit?: boolean
}) {
  const [active, setActive] = useState<{ id: string; index: number } | null>(
    null,
  )
  const [bulkConfirm, setBulkConfirm] = useState<{
    action: 'accept' | 'reject'
    changeIds: string[]
  } | null>(null)
  const focusAfterDecision = useRef(false)
  const focusSnapshot = useRef<string | null>(null)
  const documentRef = useRef(documentId)
  if (documentRef.current !== documentId) {
    documentRef.current = documentId
    setActive(null)
    setBulkConfirm(null)
  }

  const listed = changes.findIndex((change) => change.id === active?.id)
  const activeIndex =
    listed >= 0
      ? listed
      : active
        ? Math.min(active.index, changes.length - 1)
        : -1
  const activeChange = activeIndex >= 0 ? changes[activeIndex] : undefined
  const current =
    activeChange ??
    changes.find(
      (change) =>
        change.paragraphId !== undefined &&
        change.paragraphId === caret.selectedParagraphId,
    )

  const items = reviewItems(changes)
  const itemFor = (changeId: string | undefined) =>
    changeId
      ? items.find((item) => itemChangeIds(item).includes(changeId))
      : undefined
  const activeItem = itemFor(activeChange?.id)
  const currentItem = current ? itemFor(current.id) : undefined
  const status = save.saveState.status
  const unavailable = !canEdit
    ? 'This document is read-only.'
    : decision.isPending || status === 'saving'
      ? 'A save or decision is still being committed.'
      : status === 'blocked'
        ? 'The edit history is blocked; resolve it before deciding changes.'
        : status === 'stale'
          ? 'Reload before deciding changes.'
          : status === 'failed'
            ? 'The last save failed; resolve it before deciding changes.'
            : save.editsPending
              ? 'Save or discard unsaved edits before deciding changes.'
              : null
  const refused = refusedActions(model)
  const leftForWord = changesLeftForWord(model)
  const nothingListed =
    leftForWord.length > 0
      ? 'The changes left can only be decided in Word.'
      : 'There are no tracked changes.'

  function changeReason(change: DocumentChangeWire, action: DecisionAction) {
    return (
      undecidableReason(change) ??
      (refused.get(change.id) === action ? onlyInWord(action) : undefined)
    )
  }
  const supportedFor = (action: DecisionAction) =>
    changes.filter((change) => !changeReason(change, action))
  const undecidableCount = (action: DecisionAction) =>
    changes.length -
    supportedFor(action).length +
    leftForWord.reduce((total, { count }) => total + count, 0)

  function bulkUnavailable(action: DecisionAction) {
    if (changes.length === 0) return nothingListed
    if (unavailable) return unavailable
    const supported = supportedFor(action)
    if (supported.length > TRACKED_DECISION_MAX_IDS)
      return `More than ${TRACKED_DECISION_MAX_IDS} supported changes must be decided in smaller groups.`
    return supported.length === 0
      ? 'None of the listed changes can be decided here; they stay listed and unchanged in the document.'
      : undefined
  }

  function targetUnavailable(action: DecisionAction) {
    if (unavailable) return unavailable
    if (changes.length === 0) return nothingListed
    return current
      ? changeReason(current, action)
      : 'Go to a change first — use Previous, Next or the Changes list.'
  }

  const listedIds = new Set(changes.map(({ id }) => id))
  const revealed =
    decision.data?.versionId === baseVersionId
      ? (decision.data.undecidedIds ?? []).filter((id) => listedIds.has(id))
      : []

  function reveal(change: DocumentChangeWire) {
    const story =
      model && change.paragraphId
        ? editableStoryOf(model, change.paragraphId)
        : undefined
    if (!story || !change.paragraphId) {
      onNotice('This change has no editable text location to show.')
      return
    }
    const paragraph = editableParagraph(model!, change.paragraphId)
    const before = change.inlinePosition?.beforeRunId
    const offset =
      change.inlinePosition && paragraph
        ? before && paragraph.runs.some((run) => run.id === before)
          ? paragraphRunStart(paragraph, before, drafts.drafts)
          : paragraph.runs.reduce(
              (n, run) => n + (drafts.drafts[run.id] ?? run.text).length,
              0,
            )
        : change.runId && paragraph
          ? paragraphRunStart(paragraph, change.runId, drafts.drafts)
          : 0
    if (story.kind === 'document') {
      if (caret.editingKind !== 'document') caret.closeEditingStory()
      caret.selectParagraph(change.paragraphId, offset)
    } else if (
      story.kind === 'header' ||
      story.kind === 'footer' ||
      story.kind === 'footnotes'
    ) {
      caret.openEditingStory(story.kind, change.paragraphId, offset)
    } else {
      onNotice('This change is not in an editable part of the document.')
    }
  }

  function goTo(index: number) {
    const change = changes[index]
    if (!change) return
    setActive({ id: change.id, index })
    reveal(change)
  }

  function decide(
    action: DecisionAction,
    changeIds: string[],
    everything = false,
  ) {
    const supported = new Set(supportedFor(action).map(({ id }) => id))
    if (
      !canEdit ||
      unavailable ||
      !model ||
      changeIds.length === 0 ||
      changeIds.length > TRACKED_DECISION_MAX_IDS ||
      changeIds.some((id) => !supported.has(id))
    ) {
      return
    }
    const removeParagraphIds =
      action === 'reject'
        ? rejectedShellParagraphIds(model, changes, new Set(changeIds))
        : []
    decision.mutate(
      {
        baseVersionId,
        action,
        changeIds,
        ...(everything ? { everything } : {}),
        ...(removeParagraphIds.length > 0 ? { removeParagraphIds } : {}),
        ...(trackChanges !== model.trackRevisions
          ? { trackRevisions: trackChanges }
          : {}),
      },
      {
        onSuccess: (data) => {
          focusAfterDecision.current = true
          focusSnapshot.current = changeSignature(changes)
          drafts.resetHistoryAfterDecision(data.versionId, data.versionNumber)
          onSaved(data.versionId)
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === 'conflict_detected')
            save.markStale()
        },
      },
    )
  }

  function decideItem(action: 'accept' | 'reject', item: ReviewItem) {
    const lead = itemLead(item)
    const index = changes.findIndex((entry) => entry.id === lead.id)
    if (index >= 0) setActive({ id: lead.id, index })
    decide(action, itemDecisionIds(item))
  }

  const activeItemId = activeItem?.id
  useEffect(() => {
    if (!focusAfterDecision.current || decision.isPending) return undefined
    if (changeSignature(changes) === focusSnapshot.current) return undefined
    let frame = requestAnimationFrame(() => {
      focusAfterDecision.current = false
      focusSnapshot.current = null
      const card = document.querySelector<HTMLElement>(
        '[data-review-card-id][aria-current="true"]',
      )
      const panel = document.querySelector<HTMLElement>('[data-review-panel]')
      const target =
        card?.querySelector<HTMLElement>('button:not([disabled])') ??
        card?.querySelector<HTMLElement>(
          'input:not([disabled]), [tabindex="0"]',
        ) ??
        card ??
        panel
      target?.focus({ preventScroll: false })
    })
    return () => cancelAnimationFrame(frame)
  }, [changes, activeItemId, decision.isPending])

  return {
    changes,
    activeChangeId: activeChange?.id,
    activeItem,
    activeChangeIds: activeItem ? itemChangeIds(activeItem) : [],
    inlineTabChangeId: (activeChange && paintedInline(activeChange, model)
      ? activeChange
      : changes.find((change) => paintedInline(change, model))
    )?.id,
    activeIndex,
    pending: decision.isPending,
    error: decision.error
      ? decisionFailure(
          decision.error,
          changes,
          decision.variables?.changeIds ?? [],
        )
      : null,
    notice: revealed.length > 0 ? newChangesNotice(revealed.length) : null,
    leftForWord,
    changeReason,
    subjectOf: (changeId: string) =>
      model?.changeSubjects?.find((item) => item.changeId === changeId),
    unavailable,
    bulkUnavailable,
    targetUnavailable,
    undecidableCount,
    canPrevious: activeIndex > 0,
    canNext: changes.length > 0 && activeIndex < changes.length - 1,
    goTo,
    goToAdjacentInline: (fromId: string, direction: -1 | 1) => {
      for (
        let index =
          changes.findIndex((change) => change.id === fromId) + direction;
        index >= 0 && index < changes.length;
        index += direction
      ) {
        const change = changes[index]
        if (change && paintedInline(change, model)) {
          setActive({ id: change.id, index })
          caret.closeEditingStory()
          return
        }
      }
    },
    goToPrevious: () => goTo(activeIndex - 1),
    goToNext: () => goTo(activeIndex + 1),
    selectItem: (item: ReviewItem) => {
      const lead = itemLead(item)
      const index = changes.findIndex((change) => change.id === lead.id)
      if (index >= 0) goTo(index)
    },
    clearActive: () => setActive(null),
    decideItem,
    decideChange: (action: 'accept' | 'reject', change: DocumentChangeWire) => {
      const item = itemFor(change.id)
      const index = changes.findIndex((entry) => entry.id === change.id)
      if (index >= 0) setActive({ id: change.id, index })
      decide(action, item ? itemDecisionIds(item) : [change.id])
    },
    decideCurrent: (action: 'accept' | 'reject') => {
      const item = activeItem ?? currentItem
      if (item) {
        decideItem(action, item)
        return
      }
      if (!current) return
      const index = changes.findIndex((entry) => entry.id === current.id)
      if (index >= 0) setActive({ id: current.id, index })
      decide(action, [current.id])
    },
    decideAll: (action: 'accept' | 'reject') => {
      if (!model || bulkUnavailable) return
      decide(
        action,
        supported.map((change) => change.id),
      )
    },
    requestBulkDecision: (action: 'accept' | 'reject') => {
      if (!model || bulkUnavailable(action)) return
      setBulkConfirm({
        action,
        changeIds: supportedFor(action).map((change) => change.id),
      })
    },
    confirmBulkDecision: () => {
      const pending = bulkConfirm
      setBulkConfirm(null)
      if (pending) decide(pending.action, pending.changeIds, true)
    },
    cancelBulkDecision: () => setBulkConfirm(null),
    bulkConfirm,
    decideSelected: (action: 'accept' | 'reject', changeIds: string[]) => {
      const chosen = new Set(changeIds)
      decide(
        action,
        supportedFor(action)
          .filter((change) => chosen.has(change.id))
          .map((change) => change.id),
      )
    },
  }
}

function paintedInline(change: DocumentChangeWire, model?: DocumentModelWire) {
  return Boolean(
    change.kind !== 'property' &&
    model?.stories.some(
      (story) =>
        story.partName === change.storyPartName && story.kind !== 'comments',
    ) &&
    change.inlinePosition &&
    (change.inlinePosition.segments ?? [change]).some(
      (segment) => segment.text.length > 0,
    ),
  )
}
