import { editableParagraphs } from './document-model-text'
import { pictureSizeDraftId } from './document-picture-resize'
import type { StructuralDraft } from './document-structural-drafts'
import type { DraftState } from './document-save-plan'
import type { SaveBaseline } from './document-baseline-identity-keys'
import {
  remapRecordKeys,
  savedIdentities,
  savedParagraphIds,
} from './document-baseline-identity-keys'
import { continuedRunTexts } from './document-baseline-lineage'

export function remapLiveDraftState(state: DraftState, baseline: SaveBaseline) {
  const toModel = baseline.toModel
  if (!toModel) return { state, unresolved: false }
  const identities = savedIdentities(baseline)
  const paragraphMap = savedParagraphIds(identities)
  const remapParagraph = (id: string) => paragraphMap.get(id) ?? id
  const fromRunIds = new Set(
    editableParagraphs(baseline.fromModel).flatMap((paragraph) =>
      paragraph.runs.map((run) => run.id),
    ),
  )
  let unresolved = false

  const drafts: Record<string, string> = {}
  for (const [key, value] of Object.entries(state.drafts)) {
    const texts = continuedRunTexts(identities, key, value)
    if (texts) {
      Object.assign(drafts, texts)
      continue
    }
    if (fromRunIds.has(key)) unresolved = true
    drafts[key] = value
  }

  const emphasis = state.format.emphasis.flatMap((item) => {
    if (item.runId) {
      const continuations = identities.runContinuations.get(item.runId)
      if (continuations?.length) {
        return continuations.map(({ runId }) => ({ ...item, runId }))
      }
      if (fromRunIds.has(item.runId)) unresolved = true
    }
    return [
      item.paragraphId
        ? { ...item, paragraphId: remapParagraph(item.paragraphId) }
        : item,
    ]
  })

  const runsById = new Map(
    toModel.stories.flatMap((story) =>
      story.paragraphs.flatMap((paragraph) =>
        paragraph.runs.map((run) => [run.id, run] as const),
      ),
    ),
  )
  const structures = state.structures.map((item): StructuralDraft => {
    if (item.kind === 'cross-reference') {
      return {
        ...item,
        paragraphId: remapParagraph(item.paragraphId),
        targetParagraphId: remapParagraph(item.targetParagraphId),
      }
    }
    if (item.kind !== 'image-size') {
      return { ...item, paragraphId: remapParagraph(item.paragraphId) }
    }
    const continuations = identities.runContinuations.get(item.runId) ?? []
    const addressed =
      continuations.length > 1
        ? continuations.filter((continuation) =>
            runsById
              .get(continuation.runId)
              ?.preservedXmlFragments.some((fragment) =>
                /<w:drawing\b/i.test(fragment),
              ),
          )
        : continuations
    const runId =
      (addressed.length === 1 ? addressed[0]?.runId : undefined) ?? item.runId
    if (addressed.length !== 1 && fromRunIds.has(item.runId)) unresolved = true
    return {
      ...item,
      id: pictureSizeDraftId(runId),
      paragraphId: remapParagraph(item.paragraphId),
      runId,
    }
  })

  const remapped: DraftState = {
    ...state,
    drafts,
    inserts: state.inserts.map((insert) => ({
      ...insert,
      afterParagraphId: remapParagraph(insert.afterParagraphId),
      ...(insert.beforeParagraphId
        ? { beforeParagraphId: remapParagraph(insert.beforeParagraphId) }
        : {}),
    })),
    deletedParagraphIds: state.deletedParagraphIds.map(remapParagraph),
    extraRuns: remapRecordKeys(state.extraRuns, remapParagraph),
    breaks: state.breaks.map((item) => ({
      ...item,
      paragraphId: remapParagraph(item.paragraphId),
    })),
    format: {
      ...state.format,
      paragraphStyles: remapRecordKeys(
        state.format.paragraphStyles,
        remapParagraph,
      ),
      numbering: remapRecordKeys(state.format.numbering, remapParagraph),
      paragraphFormats: remapRecordKeys(
        state.format.paragraphFormats,
        remapParagraph,
      ),
      emphasis,
    },
    structures,
  }
  return { state: remapped, unresolved }
}
