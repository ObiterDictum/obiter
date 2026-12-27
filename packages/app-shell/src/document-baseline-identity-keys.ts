import type {
  DocumentModelWire,
  DocumentVersionLineage,
} from '@obiter/contracts'
import { type DraftSlot, type DraftState } from './document-save-plan'
import { lineageIdentities } from './document-baseline-lineage'

export type SaveBaseline = {
  covered: readonly DraftSlot[]
  sent: DraftState
  fromModel: DocumentModelWire
  fromVersionId?: string
  lineage?: DocumentVersionLineage
  versionId?: string
  versionNumber?: number
  toModel?: DocumentModelWire
}

export type RunContinuation = {
  runId: string
  from: number
  to: number
}

export type SavedIdentities = {
  inserted: Map<string, string>
  insertedRuns: Map<string, string>
  restoredAnchors: Map<string, string>
  restoredBeforeAnchors: Map<string, string>
  paragraphIds: Map<string, string>
  runContinuations: Map<string, RunContinuation[]>
  runReversals: Map<string, string[]>
  paragraphReversals: Map<string, string[]>
  insertReversals: Map<
    string,
    { ooxmlIds: string[]; removeParagraphId: string }
  >
}

export function savedIdentities(baseline: SaveBaseline): SavedIdentities {
  if (!baseline.lineage) return emptyIdentities()
  return lineageIdentities(baseline.lineage, baseline.toModel, baseline)
}

function emptyIdentities(): SavedIdentities {
  return {
    inserted: new Map(),
    insertedRuns: new Map(),
    restoredAnchors: new Map(),
    restoredBeforeAnchors: new Map(),
    paragraphIds: new Map(),
    runContinuations: new Map(),
    runReversals: new Map(),
    paragraphReversals: new Map(),
    insertReversals: new Map(),
  }
}

export function savedParagraphIds({
  paragraphIds,
  inserted,
}: SavedIdentities): Map<string, string> {
  return new Map([...paragraphIds, ...inserted])
}

export function sentInsertRunIds(baseline: SaveBaseline) {
  return new Set(
    baseline.sent.inserts.flatMap((insert) =>
      (insert.runs ?? []).map((run) => run.id),
    ),
  )
}

export function remapRecordKeys<T>(
  record: Record<string, T>,
  remap: (id: string) => string,
) {
  const next: Record<string, T> = {}
  for (const [key, value] of Object.entries(record)) {
    next[remap(key)] = value
  }
  return next
}
