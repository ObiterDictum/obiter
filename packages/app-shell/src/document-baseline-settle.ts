import type { DocumentModelWire, DocumentTextRunWire } from '@obiter/contracts'
import type { SaveBaseline } from './document-baseline-identity-keys'
import { editableStories, runsText } from './document-model-text'
import {
  emptyDraftState,
  splitDraftSlots,
  type DraftState,
} from './document-save-plan'
import { insertRuns, storyFlowParagraphIds } from './document-story-flow'

export const restoredParagraphId = (paragraphId: string) =>
  `pending-baseline:restore:${paragraphId}`

export function settleDraftState(
  state: DraftState,
  before: DraftState,
  baseline: SaveBaseline,
  paragraphIds: Map<string, string>,
) {
  const { fromModel, toModel, versionId = '' } = baseline
  if (!toModel) return { state, kept: true }
  const stored = editableStories(toModel).flatMap((story) => story.paragraphs)
  const runIds = new Set(stored.flatMap(({ runs }) => runs.map(({ id }) => id)))
  const moved = (runs: DocumentTextRunWire[]) =>
    runs.map((run) =>
      runIds.has(run.id) ? { ...run, id: `${versionId}:${run.id}` } : run,
    )
  const inserts = new Map(
    state.inserts.map((insert) => [
      insert.clientId,
      insert.runs ? { ...insert, runs: moved(insert.runs) } : insert,
    ]),
  )
  const storedIds = new Set(stored.map(({ id }) => id))
  for (const story of editableStories(fromModel)) {
    const order = storyFlowParagraphIds(
      story,
      before.inserts,
      before.deletedParagraphIds,
    ).map((id) => {
      const restored = restoredParagraphId(id)
      if (!paragraphIds.has(id) && inserts.has(restored))
        paragraphIds.set(id, restored)
      return paragraphIds.get(id) ?? id
    })
    for (const [index, id] of order.entries()) {
      const insert = inserts.get(id)
      const above = order[index - 1]
      const anchor = above ?? order.find((item) => storedIds.has(item))
      if (!insert || !anchor) continue
      if (!storedIds.has(anchor) && !inserts.has(anchor)) continue
      const { beforeParagraphId: _, ...rest } = insert
      inserts.delete(id)
      inserts.set(id, {
        ...rest,
        afterParagraphId: anchor,
        ...(above ? {} : { beforeParagraphId: anchor }),
      })
    }
  }
  const settled: DraftState = {
    ...state,
    inserts: [...inserts.values()],
    extraRuns: Object.fromEntries(
      Object.entries(state.extraRuns).map(([id, runs]) => [id, moved(runs)]),
    ),
  }
  const { removed } = splitDraftSlots(baseline.sent, baseline.covered)
  const comparable =
    !settled.trackedRejections.length &&
    sameLines(
      shownLines(fromModel, removed),
      shownLines(toModel, emptyDraftState()),
    )
  return {
    state: settled,
    kept:
      !comparable ||
      sameLines(shownLines(fromModel, before), shownLines(toModel, settled)),
  }
}

const sameLines = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((line, index) => line === b[index])

function shownLines(model: DocumentModelWire, state: DraftState) {
  const inserts = new Map(state.inserts.map((item) => [item.clientId, item]))
  return editableStories(model).flatMap((story) => {
    const paragraphs = new Map(story.paragraphs.map((item) => [item.id, item]))
    const ids = storyFlowParagraphIds(
      story,
      state.inserts,
      state.deletedParagraphIds,
    )
    return ids.flatMap((id) => {
      const insert = inserts.get(id)
      const paragraph = paragraphs.get(id)
      const runs = insert
        ? insertRuns(insert)
        : [...(paragraph?.runs ?? []), ...(state.extraRuns[id] ?? [])].map(
            (run) => ({ ...run, text: state.drafts[run.id] ?? run.text }),
          )
      const line = runsText(runs)
      return line ? [line] : []
    })
  })
}
