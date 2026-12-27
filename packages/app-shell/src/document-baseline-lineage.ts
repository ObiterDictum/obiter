import type {
  DocumentModelWire,
  DocumentVersionLineage,
} from '@obiter/contracts'
import { storyFlowParagraphIds } from './document-edits'
import { withStructuralDrafts } from './document-structure-fold'
import { footnoteNoteParagraphId } from './document-structural-drafts'
import {
  documentStory,
  editableParagraph,
  editableParagraphs,
  editableStoryOf,
} from './document-model-text'
import { emphasisSlotKey } from './document-save-plan'
import {
  pendingCellIdMap,
  pendingCellSlotIds,
} from './document-pending-cell-map'
import type {
  SaveBaseline,
  SavedIdentities,
  RunContinuation,
} from './document-baseline-identity-keys'
import { sentInsertRunIds } from './document-baseline-identity-keys'

export function lineageCoversCoveredSlots(
  { paragraphs, reversals = [] }: DocumentVersionLineage,
  baseline: Pick<SaveBaseline, 'covered' | 'sent' | 'fromModel'>,
): boolean {
  const { fromModel, sent } = baseline
  const cells = pendingCellSlotIds(fromModel, sent)
  const paragraphIds = new Set<string | null | undefined>([
    ...cells.paragraphIds,
    ...reversals.map((item) => item.fromParagraphId),
    ...paragraphs.map((item) => item.fromParagraphId),
    ...paragraphs.map((item) => item.insertedByIntent),
  ])
  const runIds = new Set<string | null | undefined>([
    ...cells.runIds,
    ...sentInsertRunIds(baseline),
    ...reversals.map((item) => item.fromRunId),
    ...paragraphs.flatMap((item) =>
      item.runs.flatMap((run) =>
        run.segments.map((segment) => segment.fromRunId),
      ),
    ),
  ])
  for (const id of deletedRunIds(baseline)) runIds.add(id)
  return baseline.covered.every((slot) => {
    switch (slot.kind) {
      case 'insert':
        return paragraphs.some(
          (item) =>
            item.insertedByIntent === slot.clientId &&
            (item.runs.length > 0 ||
              (item.trackedInsertChangeIds?.length && item.toParagraphId)),
        )
      case 'delete':
      case 'paragraph-style':
      case 'numbering':
      case 'paragraph-format':
        return paragraphIds.has(slot.paragraphId)
      case 'run-text':
        return (
          runIds.has(slot.runId) ||
          runText(fromModel, slot.runId) === sent.drafts[slot.runId]
        )
      case 'extra-runs': {
        const last = storyParagraph(fromModel, slot.paragraphId)?.runs.at(-1)
        return !last || runIds.has(last.id)
      }
      case 'emphasis': {
        const item = sent.format.emphasis.find(
          (item) => emphasisSlotKey(item) === slot.key,
        )
        return item?.runId
          ? runIds.has(item.runId)
          : !item?.paragraphId || paragraphIds.has(item.paragraphId)
      }
      default:
        return true
    }
  })
}

export function deletedRunIds({
  covered,
  fromModel,
}: Pick<SaveBaseline, 'covered' | 'fromModel'>) {
  return new Set(
    covered.flatMap((slot) =>
      slot.kind === 'delete'
        ? (storyParagraph(fromModel, slot.paragraphId)?.runs ?? []).map(
            (run) => run.id,
          )
        : [],
    ),
  )
}

export function lineageIdentities(
  lineage: DocumentVersionLineage,
  toModel: DocumentModelWire | undefined,
  baseline: SaveBaseline,
): SavedIdentities {
  const inserted = new Map<string, string>()
  const insertedRuns = new Map<string, string>()
  const restoredAnchors = new Map<string, string>()
  const restoredBeforeAnchors = new Map<string, string>()
  const paragraphIds = new Map<string, string>()
  const runContinuations = new Map<string, RunContinuation[]>()

  for (const entry of lineage.paragraphs) {
    if (entry.fromParagraphId && entry.toParagraphId) {
      paragraphIds.set(entry.fromParagraphId, entry.toParagraphId)
    }
    if (!entry.toParagraphId) continue
    const paragraph = toModel
      ? storyParagraph(toModel, entry.toParagraphId)
      : undefined
    for (const run of entry.runs) {
      const spans = new Map<string, { from: number; to: number }>()
      for (const segment of run.segments) {
        if (segment.fromRunId === null) continue
        const span = spans.get(segment.fromRunId)
        if (span) {
          span.from = Math.min(span.from, segment.fromOffset)
          span.to = Math.max(span.to, segment.toOffset)
        } else {
          spans.set(segment.fromRunId, {
            from: segment.fromOffset,
            to: segment.toOffset,
          })
        }
      }
      for (const [fromRunId, span] of spans) {
        const runId = paragraph?.runs[run.runIndex]?.id
        if (!runId) continue
        const continuations = runContinuations.get(fromRunId) ?? []
        continuations.push({ runId, ...span })
        runContinuations.set(fromRunId, continuations)
      }
    }
  }

  if (toModel) {
    for (const [fromId, toId] of pendingCellIdMap(
      baseline.fromModel,
      baseline.sent,
      toModel,
      paragraphIds,
    )) {
      paragraphIds.set(fromId, toId)
    }
    for (const [fromId, toId] of pendingNoteIds(
      baseline,
      toModel,
      paragraphIds,
    )) {
      paragraphIds.set(fromId, toId)
    }
  }

  for (const entry of lineage.paragraphs) {
    if (entry.fromParagraphId !== null) continue
    const intentId = entry.insertedByIntent
    if (!intentId || !entry.toParagraphId) continue
    inserted.set(intentId, entry.toParagraphId)
    if (!toModel) continue
    const run = storyParagraph(toModel, entry.toParagraphId)?.runs[0]
    if (run) insertedRuns.set(intentId, run.id)
  }

  const deleted = new Set(
    baseline.covered.flatMap((slot) =>
      slot.kind === 'delete' ? [slot.paragraphId] : [],
    ),
  )
  for (const paragraphId of deleted) {
    const order = storyFlowParagraphIds(
      editableStoryOf(baseline.fromModel, paragraphId),
      [],
      [],
    )
    const at = order.indexOf(paragraphId)
    const survives = (id: string) => !deleted.has(id)
    const previous = order.slice(0, Math.max(0, at)).reverse().find(survives)
    const next = at < 0 ? undefined : order.slice(at + 1).find(survives)
    if (previous)
      restoredAnchors.set(paragraphId, paragraphIds.get(previous) ?? previous)
    else if (next)
      restoredBeforeAnchors.set(paragraphId, paragraphIds.get(next) ?? next)
  }

  const runReversals = new Map<string, string[]>()
  const paragraphReversals = new Map<string, string[]>()
  for (const reversal of lineage.reversals ?? []) {
    if (reversal.fromRunId) {
      runReversals.set(reversal.fromRunId, [
        ...(runReversals.get(reversal.fromRunId) ?? []),
        ...reversal.rejectOoxmlIds,
      ])
    } else if (reversal.fromParagraphId) {
      paragraphReversals.set(reversal.fromParagraphId, [
        ...(paragraphReversals.get(reversal.fromParagraphId) ?? []),
        ...reversal.rejectOoxmlIds,
      ])
    }
  }

  const insertReversals = new Map<
    string,
    { ooxmlIds: string[]; removeParagraphId: string }
  >()
  for (const entry of lineage.paragraphs) {
    if (
      !entry.insertedByIntent ||
      !entry.toParagraphId ||
      !entry.trackedInsertChangeIds?.length
    ) {
      continue
    }
    insertReversals.set(entry.insertedByIntent, {
      ooxmlIds: [...entry.trackedInsertChangeIds],
      removeParagraphId: entry.toParagraphId,
    })
  }

  return {
    inserted,
    insertedRuns,
    restoredAnchors,
    restoredBeforeAnchors,
    paragraphIds,
    runContinuations,
    runReversals,
    paragraphReversals,
    insertReversals,
  }
}

const FOOTNOTE_REFERENCE = /<w:footnoteReference\b[^>]*\bw:id="(-?\d+)"/u

function pendingNoteIds(
  { fromModel, sent }: SaveBaseline,
  toModel: DocumentModelWire,
  paragraphIds: ReadonlyMap<string, string>,
): [string, string][] {
  const drafts = sent.structures.filter((item) => item.kind === 'footnote')
  if (drafts.length === 0) return []
  const painted = withStructuralDrafts(fromModel, sent.structures, sent.drafts)
  const references = (model: DocumentModelWire, paragraphId: string) =>
    (storyParagraph(model, paragraphId)?.runs ?? []).flatMap((run) => {
      const noteId = FOOTNOTE_REFERENCE.exec(
        run.preservedXmlFragments.join(''),
      )?.[1]
      return noteId ? [{ runId: run.id, noteId }] : []
    })
  const notes = documentStory(toModel, 'footnotes')?.footnoteEntries
  return drafts.flatMap((draft): [string, string][] => {
    const at = references(painted, draft.paragraphId).findIndex(
      (item) => item.runId === `${draft.id}:ref`,
    )
    const saved = references(
      toModel,
      paragraphIds.get(draft.paragraphId) ?? draft.paragraphId,
    )[at]
    const noteParagraphId = notes?.find((note) => note.id === saved?.noteId)
      ?.paragraphIds[0]
    return noteParagraphId
      ? [[footnoteNoteParagraphId(draft), noteParagraphId]]
      : []
  })
}

export function storyParagraph(model: DocumentModelWire, paragraphId: string) {
  return editableParagraph(model, paragraphId)
}

export function runText(model: DocumentModelWire, runId: string) {
  for (const paragraph of editableParagraphs(model)) {
    for (const run of paragraph.runs) {
      if (run.id === runId) return run.text
    }
  }
  return undefined
}

export function continuedRunTexts(
  identities: SavedIdentities,
  baseRunId: string,
  text: string,
) {
  const continuations = identities.runContinuations.get(baseRunId)
  return (
    continuations &&
    Object.fromEntries(
      continuations.map(({ runId, from, to }, index) => [
        runId,
        text.slice(
          index === 0 ? 0 : from,
          index === continuations.length - 1 ? undefined : to,
        ),
      ]),
    )
  )
}
