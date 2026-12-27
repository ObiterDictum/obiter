import { useEffect, useRef, useState } from 'react'
import { rebaseDraft, type EditorDraft } from '@scribo/react'
import type {
  DocumentModelResponse,
  DocumentEditOperation,
} from '@obiter/contracts'
import { newTabId } from '../../document-draft-identity'
import {
  clearCommittedDocumentDrafts,
  clearDocumentDraft,
  documentDraftKey,
  discardRecoverableDraft,
  listRecoverableDocumentDrafts,
  readDocumentDraft,
  readDocumentDraftSnapshot,
  parkActiveDocumentDraft,
  writeDocumentDraft,
  type DraftScope,
  type HeldChange,
  type RecoverableDraft,
} from '../../document-draft-store'
import { emptyDraftState, type DraftState } from '../../document-draft-state'
import {
  hasDraftState,
  removeDraftSlots,
  clearableSlots,
} from '../../document-save-slots'
import { partitionDraftState } from '../../document-save-partition'
import {
  draftStorage,
  resolveDraftScope,
  sessionDraftStorage,
} from './document-draft-storage'
import { useDraftWriterClaim } from './use-draft-writer-claim'

type Identity = Omit<DraftScope, 'tabId'>
type Recovery = {
  scope: DraftScope
  items: RecoverableDraft[]
  unavailable: boolean
}

type ActiveDraft = {
  base: DocumentModelResponse
  state: DraftState
  operations: DocumentEditOperation[]
  revision: { id: string; raw: string | null } | undefined
  held: HeldChange[]
}
type ReviewedDraft = { state: DraftState; held: readonly HeldChange[] }
type Landing = { versionId: string; saved: DraftState; unplaced?: boolean }

export const SAVE_UNCONFIRMED = 'unconfirmed'

const sentWithSave = (state: DraftState, versionId: string): HeldChange => ({
  id: versionId,
  label: 'Sent with a save',
  reason: '',
  createdAt: new Date().toISOString(),
  state,
})

export const editorDraft = (state: DraftState): EditorDraft => ({
  editor: state,
  format: state.format,
})

const draftState = (draft: EditorDraft): DraftState => ({
  ...emptyDraftState(),
  ...draft.editor,
  format: draft.format,
})

export function useScriboDrafts(
  identity: Identity,
  latest: DocumentModelResponse,
) {
  const [instanceId] = useState(newTabId)
  const [recovery, setRecovery] = useState<Recovery>()
  const [active, setActive] = useState<ActiveDraft>()
  const sent = useRef<ActiveDraft>(undefined)
  const [landing, setLanding] = useState<Landing>()
  const [generation, setGeneration] = useState(0)
  const [memory, setMemory] = useState(new Map<string, ReviewedDraft>())
  const [storage] = useState(draftStorage)
  const { organisationId, userId, documentId } = identity
  const arrived = landing && active?.base.versionId !== latest.versionId
  if (active && arrived && active.state === landing.saved) {
    setActive(undefined)
    setLanding(undefined)
  } else if (
    active &&
    arrived &&
    landing.versionId === latest.versionId &&
    !landing.unplaced
  ) {
    const carried = rebaseDraft(
      active.base.model,
      editorDraft(landing.saved),
      editorDraft(active.state),
      latest.model,
    )
    if (carried)
      setActive({
        ...active,
        base: latest,
        state: draftState(carried),
        operations: [],
        held: [],
      })
    setLanding(carried ? undefined : { ...landing, unplaced: true })
  }
  const base = active?.base ?? latest
  const scope = recovery?.scope
  useEffect(() => {
    const writer = resolveDraftScope(
      {
        organisationId,
        userId,
        documentId: 'scribo:' + documentId,
        baseVersionId: latest.versionId,
        model: undefined,
      },
      sessionDraftStorage(),
      storage,
      instanceId,
    )
    const result = storage
      ? readDocumentDraft(storage, writer, latest.versionId)
      : { status: 'unavailable' as const }

    const unavailable = result.status === 'unavailable'
    setRecovery({
      scope: writer,
      unavailable,
      items:
        storage && !unavailable
          ? listRecoverableDocumentDrafts(storage, writer)
          : [],
    })
    if (storage && result.status === 'restored' && !hasDraftState(result.state))
      clearDocumentDraft(storage, writer)
    else if (storage && result.status === 'restored') {
      const id = result.draftId
      setActive({
        base: latest,
        state: result.state,
        operations: [],
        revision: { id, raw: storage.getItem(documentDraftKey(writer, id)) },
        held: result.held,
      })
    }
  }, [organisationId, userId, documentId, instanceId, storage])
  useDraftWriterClaim({
    storage: scope ? storage : null,
    documentId,
    writerId: () => scope?.tabId ?? '',
    instanceId,
  })

  function change(operations: DocumentEditOperation[], draft: EditorDraft) {
    if (!scope) return false
    const state = draftState(draft)
    const saving = sent.current?.base.versionId === base.versionId
    if (!operations.length && !hasDraftState(state) && !saving) {
      if (storage && active) clearDocumentDraft(storage, scope)
      setActive(undefined)
      return false
    }
    return keep({
      base,
      state,
      operations,
      revision: active?.revision,
      held: active?.held ?? [],
    })
  }

  function keep(draft: ActiveDraft) {
    let { revision } = draft
    const ok =
      scope &&
      storage &&
      writeDocumentDraft(
        storage,
        scope,
        {
          baseVersionId: draft.base.versionId,
          state: draft.state,
          held: draft.held,
        },
        (id, raw) => {
          revision = { id, raw }
        },
      )
    const kept = { ...draft, revision }
    if (sent.current === draft) sent.current = kept
    setActive(kept)
    setRecovery((current) => current && { ...current, unavailable: !ok })
    return ok
  }

  function sending() {
    if (!active) return
    const draft = {
      ...active,
      held: [sentWithSave(active.state, SAVE_UNCONFIRMED)],
    }
    sent.current = draft
    keep(draft)
  }

  function mark(held: HeldChange[] | undefined) {
    const id = sent.current?.revision?.id
    const stored =
      storage && scope && id
        ? readDocumentDraftSnapshot(storage, scope, id)
        : undefined
    if (
      storage &&
      scope &&
      stored &&
      !held?.length &&
      !hasDraftState(stored.state)
    )
      clearDocumentDraft(storage, scope)
    else if (storage && scope && stored && held)
      writeDocumentDraft(storage, scope, { ...stored, held })
    if (held) setActive((current) => current && { ...current, held })
  }

  function failed(refused: boolean) {
    mark(refused ? [] : undefined)
    sent.current = undefined
    setActive((current) =>
      current && hasDraftState(current.state) ? current : undefined,
    )
  }

  function committed(versionId: string) {
    const saved = sent.current
    if (!saved) return
    if (storage && scope) {
      const revision = saved.revision
      if (
        revision?.raw &&
        storage.getItem(documentDraftKey(scope, revision.id)) === revision.raw
      ) {
        discardRecoverableDraft(storage, scope, revision.id)
      }
      mark([sentWithSave(saved.state, versionId)])
      const { covered } = partitionDraftState(saved.base.model, saved.state)
      const removed = clearCommittedDocumentDrafts(
        storage,
        scope,
        saved.base.versionId,
        (snapshot) =>
          snapshot.held.length === 0 &&
          snapshot.trackChangesFlip === undefined &&
          !hasDraftState(
            removeDraftSlots(
              snapshot.state,
              clearableSlots(covered, saved.state, snapshot.state),
            ),
          ),
      )
      setRecovery(
        (current) =>
          current && {
            ...current,
            items: current.items.filter(
              (item) => !removed.includes(item.draftId),
            ),
          },
      )
    }
    setLanding({ versionId, saved: saved.state })
  }

  function reviewLatest() {
    if (!scope || !active || !recovery) return
    const parked =
      storage && !recovery.unavailable
        ? parkActiveDocumentDraft(storage, scope, base.versionId)
        : undefined
    const item = parked ?? {
      draftId: newTabId(),
      writerId: scope.tabId,
      baseVersionId: base.versionId,
      updatedAt: new Date().toISOString(),
      status: 'parked' as const,
    }
    if (!parked)
      setMemory((current) => new Map(current).set(item.draftId, active))
    setRecovery({
      ...recovery,
      unavailable: !parked,
      items: [item, ...recovery.items],
    })
    setActive(undefined)
    setLanding(undefined)
    setGeneration((value) => value + 1)
  }
  function read(id: string): ReviewedDraft | undefined {
    return (
      memory.get(id) ??
      (storage && scope
        ? readDocumentDraftSnapshot(storage, scope, id)
        : undefined)
    )
  }
  function discard(id: string) {
    if (storage && scope) discardRecoverableDraft(storage, scope, id)
    setMemory((current) => {
      const next = new Map(current)
      next.delete(id)
      return next
    })
    setRecovery(
      (current) =>
        current && {
          ...current,
          items: current.items.filter((item) => item.draftId !== id),
        },
    )
  }
  function restore(state: DraftState, id: string, complete: boolean) {
    const stored = change([], { editor: state, format: state.format })
    if (stored && complete) discard(id)
    setGeneration((value) => value + 1)
  }
  return {
    base,
    active,
    dirty: Boolean(active && active.state !== landing?.saved),
    unplaced: Boolean(active && landing?.unplaced),
    recovery,
    memoryOnly: Boolean(memory.size || recovery?.unavailable),
    change,
    sending,
    failed,
    committed,
    decided: (versionId: string) =>
      setLanding({ versionId, saved: emptyDraftState() }),
    reviewLatest,
    read,
    discard,
    restore,
    generation,
  }
}
