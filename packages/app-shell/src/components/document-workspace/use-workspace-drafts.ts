import { useEffect, useRef, useState } from 'react'
import type { DocumentEditRequest } from '@obiter/contracts'
import type { BreakDraft, LocalInsert } from '../../document-edits'
import type { StructuralDraft } from '../../document-structural-drafts'
import {
  adoptDocumentDraft,
  clearDocumentDraft,
  clearCommittedDocumentDrafts,
  discardDocumentDrafts,
  discardRecoverableDraft,
  listRecoverableDocumentDrafts,
  readDocumentDraft,
  rememberDocumentDraftUser,
  writeDocumentDraft,
  type HeldChange,
  type RecoverableDraft,
} from '../../document-draft-store'
import { useWorkspaceDraftHistory } from '../../document-editor-history'
import { usePicture } from './use-picture-selection'
import {
  draftStorage,
  resolveDraftScope,
  sessionDraftStorage,
} from './document-draft-storage'
import { useDraftWriterClaim } from './use-draft-writer-claim'
import { useSaveBaseline, type BaselineBlockReason } from './use-save-baseline'
import type { FormatDrafts } from '../../document-format-edits'
import type { HistoryEdit } from '../../document-history-grouping'
import {
  clearableSlots,
  emptyDraftState,
  hasDraftState,
  removeDraftSlots,
  type DraftSlot,
  type DraftState,
} from '../../document-save-plan'
import type {
  DraftPersistence,
  WorkspaceDraftScope,
} from './document-workspace-draft-scope'
import { createWorkspaceDraftEdits } from './workspace-draft-edits'
import { useParkedDraftReview } from './use-parked-draft-review'

export type WorkspaceDrafts = ReturnType<typeof useWorkspaceDrafts>

export type ChromeDrafts = Pick<
  WorkspaceDrafts,
  | 'restored'
  | 'recoverable'
  | 'staleDraft'
  | 'restoreRecoverable'
  | 'discardRecoverable'
  | 'discardStaleDraft'
  | 'parkedDraftStates'
  | 'reviewParkedDraft'
  | 'applyParkedDraft'
  | 'documentId'
>

export function chromeDraftsOf(drafts: WorkspaceDrafts): ChromeDrafts {
  return {
    restored: drafts.restored,
    recoverable: drafts.recoverable,
    staleDraft: drafts.staleDraft,
    restoreRecoverable: drafts.restoreRecoverable,
    discardRecoverable: drafts.discardRecoverable,
    discardStaleDraft: drafts.discardStaleDraft,
    parkedDraftStates: drafts.parkedDraftStates,
    reviewParkedDraft: drafts.reviewParkedDraft,
    applyParkedDraft: drafts.applyParkedDraft,
    documentId: drafts.documentId,
  }
}

type DraftBundle = {
  state: DraftState
  held: HeldChange[]
  trackChangesFlip?: boolean
}

export function useWorkspaceDrafts(arriving: WorkspaceDraftScope) {
  const [bundle, setBundle] = useState<DraftBundle>({
    state: emptyDraftState(),
    held: [],
  })
  const history = useWorkspaceDraftHistory()
  const [persistence, setPersistence] = useState<DraftPersistence>('ok')
  const [restored, setRestored] = useState(false)
  const [blockedReason, setBlockedReason] =
    useState<BaselineBlockReason | null>(null)
  const [recoverable, setRecoverable] = useState<RecoverableDraft[]>([])
  const [hydrated, setHydrated] = useState(false)
  const instanceId = useRef(
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${String(Date.now())}-${String(Math.random())}`,
  )
  const committedToggle = useRef<boolean | undefined>(undefined)
  const acknowledgedSlots = useRef<{
    covered: readonly DraftSlot[]
    sent: DraftState
  } | null>(null)
  const bundleRef = useRef(bundle)
  bundleRef.current = bundle
  function applyBundle(recipe: (current: DraftBundle) => DraftBundle) {
    const next = recipe(bundleRef.current)
    bundleRef.current = next
    setBundle(next)
  }
  const baseline = useSaveBaseline({
    history,
    arrived: {
      documentId: arriving.documentId,
      versionId: arriving.baseVersionId,
      versionNumber: arriving.baseVersionNumber,
      model: arriving.model,
    },
    modelError: arriving.modelError ?? false,
    state: {
      read: () => bundleRef.current.state,
      write: (update) => {
        acknowledgedSlots.current = null
        setState(update)
      },
    },
    onBlocked: setBlockedReason,
  })
  const { shown } = baseline
  const scope = {
    ...arriving,
    model: shown.model,
    baseVersionId: shown.versionId,
  }
  if (scope.model?.trackRevisions === committedToggle.current) {
    committedToggle.current = undefined
  }
  const storage = draftStorage()
  const session = sessionDraftStorage()
  const storedScope = () =>
    resolveDraftScope(scope, session, storage, instanceId.current)
  useEffect(() => {
    if (scope.userId && scope.userId !== 'anonymous') {
      rememberDocumentDraftUser(scope.userId)
    }
  }, [scope.userId])

  useEffect(() => {
    if (hydrated) return
    if (!scope.baseVersionId) return
    if (!storage) {
      setPersistence('unavailable')
      setHydrated(true)
      return
    }
    const writer = storedScope()
    const result = readDocumentDraft(storage, writer, scope.baseVersionId)
    const extras = listRecoverableDocumentDrafts(
      storage,
      writer,
      result.status === 'restored' ? result.draftId : undefined,
    )
    if (result.status === 'unavailable') setPersistence('unavailable')
    else if (result.status === 'restored') {
      applyBundle(() => ({
        state: result.state,
        held: result.held,
        ...(result.trackChangesFlip !== undefined
          ? { trackChangesFlip: result.trackChangesFlip }
          : {}),
      }))
      setRestored(true)
      setRecoverable(extras)
    } else {
      setRecoverable(extras)
    }
    setHydrated(true)
  }, [scope.baseVersionId, storage, hydrated])

  function unacknowledged(state: DraftState) {
    const acknowledged = acknowledgedSlots.current
    if (!acknowledged) return state
    const { covered, sent } = acknowledged
    const slots = clearableSlots(covered, sent, state)
    if (slots.length === 0) acknowledgedSlots.current = null
    return removeDraftSlots(state, slots)
  }

  function persistBundle(next: DraftBundle) {
    if (!hydrated || !storage || !scope.baseVersionId) return
    const writer = storedScope()
    next = { ...next, state: unacknowledged(next.state) }
    const flipPending =
      next.trackChangesFlip !== undefined &&
      next.trackChangesFlip !==
        (committedToggle.current ?? scope.model?.trackRevisions)
    if (!hasDraftState(next.state) && next.held.length === 0 && !flipPending) {
      clearDocumentDraft(storage, writer)
      return
    }
    const ok = writeDocumentDraft(storage, writer, {
      baseVersionId: scope.baseVersionId,
      state: next.state,
      held: next.held,
      ...(flipPending ? { trackChangesFlip: next.trackChangesFlip } : {}),
    })
    setPersistence(ok ? 'ok' : 'unavailable')
  }

  useEffect(() => {
    persistBundle(bundle)
  }, [
    bundle,
    scope.baseVersionId,
    scope.model?.trackRevisions,
    storage,
    hydrated,
  ])

  function acknowledgeSave(
    covered: readonly DraftSlot[],
    sent: DraftState,
    {
      baseVersionId,
      trackChanges,
    }: Pick<DocumentEditRequest, 'baseVersionId' | 'trackChanges'>,
  ) {
    if (trackChanges !== undefined) committedToggle.current = trackChanges
    acknowledgedSlots.current = { covered, sent }
    if (storage) {
      const removed = clearCommittedDocumentDrafts(
        storage,
        storedScope(),
        baseVersionId,
        (snapshot) =>
          snapshot.held.length === 0 &&
          (snapshot.trackChangesFlip === undefined ||
            snapshot.trackChangesFlip === trackChanges) &&
          !hasDraftState(
            removeDraftSlots(
              snapshot.state,
              clearableSlots(covered, sent, snapshot.state),
            ),
          ),
      )
      if (removed.length > 0) {
        setRecoverable((current) =>
          current.filter((draft) => !removed.includes(draft.draftId)),
        )
      }
    }
    persistBundle(bundleRef.current)
  }
  useDraftWriterClaim({
    storage,
    documentId: scope.documentId,
    writerId: () => storedScope().tabId,
    instanceId: instanceId.current,
  })
  function checkpoint(edit?: HistoryEdit) {
    history.record(bundleRef.current.state, edit)
  }

  function commitSaveBoundary(...saved: Parameters<typeof baseline.commit>) {
    const [covered, sent] = saved
    const { resolved, reason } = baseline.commit(...saved)
    if (!resolved) clearSlots(covered, sent)
    setBlockedReason(resolved ? null : (reason ?? 'lineage'))
  }
  function resetHistoryAfterDecision(id?: string, version?: number) {
    history.clear()
    baseline.clear()
    setBlockedReason(null)
    if (id) baseline.markDecisionCommitted(id, version)
  }
  function resetDrafts() {
    committedToggle.current = undefined
    acknowledgedSlots.current = null
    applyBundle(() => ({ state: emptyDraftState(), held: [] }))
    history.clear()
    baseline.clear()
    setRestored(false)
    setRecoverable([])
    setBlockedReason(null)
  }
  function setState(update: (current: DraftState) => DraftState) {
    applyBundle((current) => ({ ...current, state: update(current.state) }))
  }

  const edits = createWorkspaceDraftEdits({
    getModel: () => scope.model,
    getState: () => bundleRef.current.state,
    setState,
    checkpoint,
  })
  const parkedReview = useParkedDraftReview({
    storage,
    storedScope,
    model: scope.model,
    currentState: () => bundleRef.current.state,
    mergeAppliable: (appliable) => {
      checkpoint()
      setState((current) => ({
        ...current,
        drafts: { ...current.drafts, ...appliable.drafts },
        deletedParagraphIds: [
          ...new Set([
            ...current.deletedParagraphIds,
            ...appliable.deletedParagraphIds,
          ]),
        ],
        inserts: [
          ...current.inserts,
          ...appliable.inserts.filter(
            (item) =>
              !current.inserts.some(
                (existing) => existing.clientId === item.clientId,
              ),
          ),
        ],
      }))
    },
  })

  function clearSlots(slots: readonly DraftSlot[], sent?: DraftState) {
    if (slots.length === 0) return
    applyBundle((current) => ({
      ...current,
      state: removeDraftSlots(
        current.state,
        sent ? clearableSlots(slots, sent, current.state) : slots,
      ),
    }))
  }

  function discardHeld(ids: readonly string[]) {
    const drop = new Set(ids)
    applyBundle((current) => ({
      ...current,
      held: current.held.filter((item) => !drop.has(item.id)),
    }))
  }

  function discardStaleDraft() {
    setRecoverable((current) =>
      current.filter((item) => item.status !== 'parked'),
    )
    if (storage) discardDocumentDrafts(storage, storedScope())
  }

  function restoreRecoverable(draftId: string) {
    if (!storage || !scope.baseVersionId) return
    const result = adoptDocumentDraft(storage, storedScope(), draftId)
    if (result.status !== 'restored') return
    history.clear()
    baseline.clear()
    setBlockedReason(null)
    applyBundle(() => ({
      state: result.state,
      held: result.held,
      ...(result.trackChangesFlip !== undefined
        ? { trackChangesFlip: result.trackChangesFlip }
        : {}),
    }))
    setRestored(true)
    setRecoverable((current) =>
      current.filter((item) => item.draftId !== draftId),
    )
  }

  function discardRecoverable(draftId: string) {
    if (storage) discardRecoverableDraft(storage, scope, draftId)
    setRecoverable((current) =>
      current.filter((item) => item.draftId !== draftId),
    )
  }

  function undoDraft() {
    const snapshot = history.stepBack(bundleRef.current.state)
    if (!snapshot) return null
    applyBundle((current) => ({ ...current, state: snapshot }))
    return snapshot
  }

  function redoDraft() {
    const snapshot = history.stepForward(bundleRef.current.state)
    if (!snapshot) return null
    applyBundle((current) => ({ ...current, state: snapshot }))
    return snapshot
  }

  function setField<K extends 'format' | 'breaks' | 'structures'>(
    key: K,
    update: (current: DraftState[K]) => DraftState[K],
  ) {
    const current = bundleRef.current.state
    const next = update(current[key])
    if (next === current[key]) return
    history.record(current)
    applyBundle((bundle) => ({
      ...bundle,
      state: { ...bundle.state, [key]: next },
    }))
  }
  const setFormat = (update: (current: FormatDrafts) => FormatDrafts) =>
    setField('format', update)
  const setBreaks = (update: (current: BreakDraft[]) => BreakDraft[]) =>
    setField('breaks', update)
  const setStructures = (
    update: (current: StructuralDraft[]) => StructuralDraft[],
  ) => setField('structures', update)

  const picture = usePicture({
    trackChanges:
      bundle.trackChangesFlip ?? scope.model?.trackRevisions ?? false,
    drafts: { structures: bundle.state.structures, setStructures },
  })
  function setTrackChangesFlip(value: boolean | undefined) {
    applyBundle((current) =>
      value === undefined
        ? { state: current.state, held: current.held }
        : { ...current, trackChangesFlip: value },
    )
  }
  function pendingTrackFlip() {
    const flip = bundleRef.current.trackChangesFlip
    return flip !== undefined &&
      flip !== (committedToggle.current ?? scope.model?.trackRevisions)
      ? flip
      : undefined
  }
  function trackFlipPendingNow() {
    return pendingTrackFlip() !== undefined
  }

  return {
    trackChangesFlip: bundle.trackChangesFlip,
    setTrackChangesFlip,
    state: bundle.state,
    drafts: bundle.state.drafts,
    inserts: bundle.state.inserts,
    deletedParagraphIds: bundle.state.deletedParagraphIds,
    extraRuns: bundle.state.extraRuns,
    format: bundle.state.format,
    breaks: bundle.state.breaks,
    structures: bundle.state.structures,
    latestState: () => bundleRef.current.state,
    unsavedState: () => unacknowledged(bundleRef.current.state),
    setDrafts: (
      update: (current: Record<string, string>) => Record<string, string>,
    ) =>
      setState((current) => ({ ...current, drafts: update(current.drafts) })),
    setInserts: (update: (current: LocalInsert[]) => LocalInsert[]) =>
      setState((current) => ({ ...current, inserts: update(current.inserts) })),
    setFormat,
    setBreaks,
    setStructures,
    resetDrafts,
    clearSlots,
    commitSaveBoundary,
    acknowledgeSave,
    resetHistoryAfterDecision,
    held: bundle.held,
    discardHeld,
    persistence,
    restored,
    lineageUnresolved: blockedReason !== null,
    blockedReason,
    shown,
    caretCarry: baseline.caretCarry,
    paragraphKeys: baseline.paragraphKeys,
    saveInFlight: baseline.saveInFlight,
    boundaryPending: baseline.pendingVersion !== null,
    markDecisionCommitted: baseline.markDecisionCommitted,
    staleDraft:
      recoverable.find((item) => item.status === 'parked')?.baseVersionId ??
      null,
    discardStaleDraft,
    recoverable,
    restoreRecoverable,
    discardRecoverable,
    ...parkedReview,
    documentId: scope.documentId,
    undoDraft,
    redoDraft,
    picture,
    ...edits,
    canUndo: history.canUndo && blockedReason === null,
    canRedo: history.canRedo && blockedReason === null,
    trackFlipPending:
      bundle.trackChangesFlip !== undefined &&
      bundle.trackChangesFlip !==
        (committedToggle.current ?? scope.model?.trackRevisions),
    trackFlipPendingNow,
    pendingTrackFlip,
  }
}
