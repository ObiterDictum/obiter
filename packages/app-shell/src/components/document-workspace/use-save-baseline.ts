import { useRef, useState } from 'react'
import { useBrowserLayoutEffect } from './use-browser-layout-effect'
import type { DocumentModelWire } from '@obiter/contracts'
import {
  lineageCoversCoveredSlots,
  rebaseLiveDraftState,
  savedIdentities,
  savedParagraphIds,
  translateSnapshot,
  type SaveBaseline,
} from '../../document-history-baseline'
import type { DraftSlot, DraftState } from '../../document-save-plan'
import { caretOnScreen, type CaretCarry } from './caret-lineage'
import type { useWorkspaceDraftHistory } from '../../document-editor-history'

type DraftHistory = ReturnType<typeof useWorkspaceDraftHistory>

export type BaselineBlockReason = 'lineage' | 'newer-version' | 'reload-failed'

export type BaselineCommitResult = {
  resolved: boolean
  reason?: BaselineBlockReason
}

export type ModelVersion = {
  documentId: string
  versionId: string | undefined
  versionNumber: number | undefined
  model: DocumentModelWire | undefined
}

const NO_KEYS: ReadonlyMap<string, string> = new Map()

export function useSaveBaseline({
  history,
  arrived,
  modelError,
  state,
  onBlocked,
}: {
  history: DraftHistory
  arrived: ModelVersion
  modelError: boolean
  state: {
    read: () => DraftState
    write: (update: (current: DraftState) => DraftState) => void
  }
  onBlocked: (reason: BaselineBlockReason | null) => void
}) {
  const pending = useRef<SaveBaseline | null>(null)
  const saveInFlight = useRef(false)
  const decisionPending = useRef<{
    versionId: string
    versionNumber: number | undefined
    fromVersionId: string | undefined
  } | null>(null)
  const [pendingVersion, setPendingVersion] = useState<string | null>(null)
  const [adopted, setAdopted] = useState(arrived)
  const [caretCarry, setCaretCarry] = useState<CaretCarry | null>(null)
  const [paragraphKeys, setParagraphKeys] = useState(NO_KEYS)
  const shown =
    adopted.model &&
    adopted.documentId === arrived.documentId &&
    adopted.versionId !== arrived.versionId
      ? adopted
      : arrived

  useBrowserLayoutEffect(() => {
    const boundary = pending.current
    const expected = decisionPending.current ?? boundary
    if (
      !boundary &&
      !saveInFlight.current &&
      (!arrived.model !== !adopted.model ||
        arrived.versionId !== adopted.versionId ||
        arrived.documentId !== adopted.documentId)
    )
      setAdopted(arrived)
    if (!expected) return
    if (modelError) {
      onBlocked('reload-failed')
      return
    }
    if (!arrived.model) return
    if (arrived.versionId !== expected.versionId) {
      if (precedes(arrived, expected)) return
      decisionPending.current = null
      setPendingVersion(null)
      onBlocked('newer-version')
      return
    }
    if (!boundary || expected !== boundary) {
      decisionPending.current = null
      setPendingVersion(null)
      onBlocked(null)
      return
    }
    const live = state.read()
    const caret = caretOnScreen(boundary.fromModel, live)
    if (caret?.composing) return
    const resolved = { ...boundary, toModel: arrived.model }
    const { state: rebased, unresolved } = rebaseLiveDraftState(live, resolved)
    const { translated } = history.translate((snapshot) =>
      translateSnapshot(snapshot, resolved),
    )
    const paragraphIds = savedParagraphIds(savedIdentities(resolved))
    state.write(() => rebased)
    setParagraphKeys(
      (keys) =>
        new Map(
          [...paragraphIds].map(([from, to]) => [to, keys.get(from) ?? from]),
        ),
    )
    setCaretCarry({ paragraphIds, caret })
    setAdopted(arrived)
    pending.current = null
    setPendingVersion(null)
    onBlocked(unresolved || !translated ? 'lineage' : null)
  })

  return {
    commit(
      covered: readonly DraftSlot[],
      sent: DraftState,
      fromModel: DocumentModelWire,
      fromVersionId: string | undefined,
      lineage?: SaveBaseline['lineage'],
      versionId?: string,
      versionNumber?: number,
    ): BaselineCommitResult {
      const boundary: SaveBaseline = {
        covered,
        sent,
        fromModel,
        fromVersionId,
        lineage,
        versionId,
        versionNumber,
      }
      saveInFlight.current = false
      history.discardRedo()
      if (
        !lineage ||
        !versionId ||
        !lineageCoversCoveredSlots(lineage, boundary)
      ) {
        pending.current = null
        setPendingVersion(null)
        return covered.length === 0
          ? { resolved: true }
          : { resolved: false, reason: 'lineage' }
      }
      pending.current = boundary
      setPendingVersion(versionId)
      return { resolved: true }
    },
    clear() {
      pending.current = null
      decisionPending.current = null
      setPendingVersion(null)
    },
    markDecisionCommitted(versionId: string, versionNumber?: number) {
      decisionPending.current = {
        versionId,
        versionNumber,
        fromVersionId: arrived.versionId,
      }
      setPendingVersion(versionId)
    },
    pendingVersion,
    caretCarry,
    paragraphKeys,
    saveInFlight,
    shown,
  }
}

function precedes(
  arrived: ModelVersion,
  expected: Pick<SaveBaseline, 'fromVersionId' | 'versionNumber'>,
) {
  return (
    arrived.versionId === expected.fromVersionId ||
    (arrived.versionNumber !== undefined &&
      expected.versionNumber !== undefined &&
      arrived.versionNumber < expected.versionNumber)
  )
}
