import type { DocumentModelWire, DocumentTextRunWire } from '@obiter/contracts'
import { remapLiveDraftState } from './document-baseline-draft-remap'
import {
  savedIdentities,
  savedParagraphIds,
  type SaveBaseline,
} from './document-baseline-identity-keys'
import { settleDraftState } from './document-baseline-settle'
import { restoreDeleted } from './document-baseline-translate'
import {
  editableParagraph,
  editableParagraphs,
  runsText,
  textDiff,
  type TextDiff,
} from './document-model-text'
import {
  clearableSlots,
  removeDraftSlots,
  splitDraftSlots,
  type DraftState,
} from './document-save-plan'
import { applyReplaceRange, blockRuns, blockText } from './document-word-edits'
import { appendRuns } from './document-write-runs'

export function rebaseLiveDraftState(
  live: DraftState,
  baseline: SaveBaseline & { toModel: DocumentModelWire },
) {
  const { covered, fromModel, toModel } = baseline
  const identities = savedIdentities(baseline)
  const paragraphIds = savedParagraphIds(identities)
  const saved = splitDraftSlots(baseline.sent, covered).removed
  const stored = saved.inserts.filter((item) => paragraphIds.has(item.clientId))
  const storedIds = new Set(stored.map((item) => item.clientId))
  const liveInserts = new Set(live.inserts.map((item) => item.clientId))
  const settled = covered.filter(
    (slot) => slot.kind === 'structure' && slot.structureKind === 'footnote',
  )
  const rest = removeDraftSlots(live, [
    ...clearableSlots(covered, saved, live),
    ...settled,
  ])
  const runOwners = new Map(
    editableParagraphs(fromModel).flatMap((paragraph) =>
      paragraph.runs.map((run) => [run.id, paragraph.id] as const),
    ),
  )
  const remapped = remapLiveDraftState(
    {
      ...rest,
      drafts: Object.fromEntries(
        Object.entries(rest.drafts).filter(([runId]) => !runOwners.has(runId)),
      ),
      extraRuns: {},
      inserts: rest.inserts.filter((item) => !storedIds.has(item.clientId)),
    },
    baseline,
  )
  let unresolved = remapped.unresolved
  let state = remapped.state
  const edited = new Set([
    ...[live, saved].flatMap(({ drafts, extraRuns }) => [
      ...Object.keys(drafts).flatMap((runId) => runOwners.get(runId) ?? []),
      ...Object.keys(extraRuns),
    ]),
    ...stored
      .map((item) => item.clientId)
      .filter((clientId) => liveInserts.has(clientId)),
  ])
  for (const id of edited) {
    const before = blockRuns(fromModel, saved, id)
    const after = blockRuns(fromModel, live, id)
    const { edits, added } = runEdits(before, after)
    if (edits.length === 0 && added.length === 0) continue
    const target = paragraphIds.get(id) ?? id
    if (!editableParagraph(toModel, target)) {
      if (saved.deletedParagraphIds.includes(id)) continue
      unresolved ||=
        paragraphIds.has(id) || editableParagraph(fromModel, id) !== undefined
      state = {
        ...state,
        extraRuns: { ...state.extraRuns, [target]: after },
      }
      continue
    }
    const elsewhere = textDiff(
      runsText(before),
      blockText(toModel, state, target),
    )
    for (const edit of edits.reverse()) {
      const next = applyReplaceRange(
        toModel,
        state,
        target,
        movedBy(elsewhere, edit.from),
        movedBy(elsewhere, edit.to),
        edit.insert,
      )
      if (next) state = { ...state, ...next.state }
    }
    state = { ...state, ...appendRuns(state, target, added) }
  }
  const removed = stored.flatMap((item) =>
    liveInserts.has(item.clientId)
      ? []
      : [paragraphIds.get(item.clientId) ?? item.clientId],
  )
  state = structuredClone(state)
  state.deletedParagraphIds.push(...removed)
  for (const slot of covered) {
    if (
      slot.kind === 'delete' &&
      !live.deletedParagraphIds.includes(slot.paragraphId) &&
      !restoreDeleted(state, slot.paragraphId, baseline, identities, live)
    )
      unresolved = true
  }
  const carried = settleDraftState(state, live, baseline, paragraphIds)
  return {
    state: carried.state,
    unresolved: unresolved || !carried.kept,
    paragraphIds,
  }
}

function runEdits(
  before: readonly DocumentTextRunWire[],
  after: readonly DocumentTextRunWire[],
) {
  const known = new Set(before.map((run) => run.id))
  const kept = new Map(after.map((run) => [run.id, run.text]))
  const added = after.filter((run) => !known.has(run.id))
  const inOrder = [...before.filter((run) => kept.has(run.id)), ...added]
  if (inOrder.some((run, index) => run.id !== after[index]?.id)) {
    return { edits: [textDiff(runsText(before), runsText(after))], added: [] }
  }
  let start = 0
  const edits = before.flatMap((run) => {
    const { from, to, insert } = textDiff(run.text, kept.get(run.id) ?? '')
    const edit = { from: start + from, to: start + to, insert }
    start += run.text.length
    return from === to && insert === '' ? [] : [edit]
  })
  return { edits, added }
}

function movedBy({ from, to, insert }: TextDiff, offset: number) {
  if (offset <= from) return offset
  return Math.max(offset, to) + from + insert.length - to
}
