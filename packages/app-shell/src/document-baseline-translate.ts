import { insertPlainText, insertRuns, type LocalInsert } from './document-edits'
import { mergeEmphasis, paragraphNumPr } from './document-format-edits'
import { runsText } from './document-model-text'
import { paragraphFormatOf } from './document-paragraph-format'
import { pictureFrameOf } from './document-picture-resize'
import {
  emphasisSlotKey,
  removeDraftSlots,
  type DraftState,
  type StructureKind,
} from './document-save-plan'
import type { SaveBaseline } from './document-baseline-identity-keys'
import {
  savedIdentities,
  savedParagraphIds,
  sentInsertRunIds,
  type SavedIdentities,
} from './document-baseline-identity-keys'
import { remapLiveDraftState } from './document-baseline-draft-remap'
import { settleDraftState } from './document-baseline-settle'
import {
  continuedRunTexts,
  deletedRunIds,
  runText,
  storyParagraph,
} from './document-baseline-lineage'
import {
  addTrackedRejection,
  preEmphasisForRange,
  preEmphasisForRun,
  restoreInsert,
  reversalParagraphFormat,
  sameParagraphFormat,
  sectionReversal,
} from './document-baseline-reversal'

const STRUCTURE_KIND_REMOVABLE = {
  table: false,
  'table-structure': false,
  image: false,
  'image-size': true,
  link: true,
  'cross-reference': false,
  'page-number': false,
  footnote: false,
  'footnote-removal': false,
  'table-of-contents': false,
  'table-of-authorities': false,
  'table-of-authorities-refresh': false,
  'defined-term': false,
} satisfies Record<StructureKind, boolean>

export function translateSnapshot(
  snapshot: DraftState,
  baseline: SaveBaseline,
): DraftState | null {
  const { covered, fromModel, toModel, sent } = baseline
  const next = structuredClone(removeDraftSlots(snapshot, covered))
  const identities = savedIdentities(baseline)
  const deletedRuns = deletedRunIds(baseline)
  for (const id of deletedRuns) delete next.drafts[id]
  const settledRunIds = new Set([...sentInsertRunIds(baseline), ...deletedRuns])
  const stored: Pick<DraftState, 'drafts' | 'deletedParagraphIds'> = {
    drafts: {},
    deletedParagraphIds: [],
  }
  let emphasis: DraftState['format']['emphasis'] = []
  const savedId = (id: string) => identities.paragraphIds.get(id) ?? id
  const isStored = (id: string) => !toModel || storyParagraph(toModel, id)
  const rejected = (reversal: string[] | undefined) => {
    if (reversal) addTrackedRejection(next, reversal)
    return reversal !== undefined
  }
  const restoreRun = (
    runId: string,
    isSaved?: (text: string) => boolean,
    extra = '',
  ) => {
    if (rejected(identities.runReversals.get(runId))) return true
    if (settledRunIds.has(runId)) return true
    const text = snapshot.drafts[runId] ?? runText(fromModel, runId)
    if (text === undefined || isSaved?.(text)) return true
    const texts = continuedRunTexts(identities, runId, text + extra)
    Object.assign(stored.drafts, texts)
    return texts !== undefined
  }

  for (const slot of covered) {
    switch (slot.kind) {
      case 'run-text': {
        const saved = sent.drafts[slot.runId] ?? runText(fromModel, slot.runId)
        if (!restoreRun(slot.runId, (text) => text === saved)) return null
        break
      }
      case 'extra-runs': {
        const last = storyParagraph(fromModel, slot.paragraphId)?.runs.at(-1)
        const extra = runsText(snapshot.extraRuns[slot.paragraphId] ?? [])
        if (last && !restoreRun(last.id, undefined, extra)) return null
        break
      }
      case 'paragraph-style': {
        const { paragraphId } = slot
        if (rejected(identities.paragraphReversals.get(paragraphId))) break
        const original = storyParagraph(fromModel, paragraphId)?.styleId
        const style = snapshot.format.paragraphStyles[paragraphId] ?? original
        const target = savedId(paragraphId)
        if (
          style !== undefined &&
          style !== (sent.format.paragraphStyles[paragraphId] ?? original) &&
          isStored(target)
        )
          next.format.paragraphStyles[target] = style
        break
      }
      case 'insert': {
        const reversal = identities.insertReversals.get(slot.clientId)
        if (reversal) {
          addTrackedRejection(next, reversal.ooxmlIds, [
            reversal.removeParagraphId,
          ])
          break
        }
        const paragraphId = identities.inserted.get(slot.clientId)
        if (!paragraphId) return null
        const byId = (item: LocalInsert) => item.clientId === slot.clientId
        const insert = snapshot.inserts.find(byId)
        if (!insert) {
          stored.deletedParagraphIds.push(paragraphId)
          break
        }
        const saved = sent.inserts.find(byId)
        const text = insertPlainText(insert)
        if (text === (saved ? insertPlainText(saved) : '')) break
        const runs = toModel && storyParagraph(toModel, paragraphId)?.runs
        if (runs?.length)
          for (const [index, run] of runs.entries())
            stored.drafts[run.id] = index === 0 ? text : ''
        else next.extraRuns[paragraphId] = insertRuns(insert)
        break
      }
      case 'delete':
        if (
          !snapshot.deletedParagraphIds.includes(slot.paragraphId) &&
          !restoreDeleted(
            next,
            slot.paragraphId,
            baseline,
            identities,
            snapshot,
          )
        )
          return null
        break
      case 'emphasis': {
        const item = sent.format.emphasis.find(
          (item) => emphasisSlotKey(item) === slot.key,
        )
        if (!item) break
        const { runId, paragraphId, from, to } = item
        if (
          rejected(
            identities.runReversals.get(runId ?? '') ??
              identities.paragraphReversals.get(paragraphId ?? ''),
          )
        )
          break
        if (runId) {
          const inverse = preEmphasisForRun(fromModel, runId)
          if (!inverse) break
          const continuations = identities.runContinuations.get(runId)
          if (!continuations) return null
          for (const { runId } of continuations)
            emphasis = mergeEmphasis(emphasis, { runId, ...inverse })
        } else if (
          paragraphId !== undefined &&
          from !== undefined &&
          to !== undefined
        ) {
          const inverse = preEmphasisForRange(fromModel, paragraphId, from, to)
          if (inverse)
            next.format.emphasis = mergeEmphasis(next.format.emphasis, {
              paragraphId: savedId(paragraphId),
              from,
              to,
              ...inverse,
            })
        }
        break
      }
      case 'numbering': {
        const { paragraphId } = slot
        if (rejected(identities.paragraphReversals.get(paragraphId))) break
        const paragraph = storyParagraph(fromModel, paragraphId)
        if (paragraph)
          next.format.numbering[savedId(paragraphId)] = paragraphNumPr(
            paragraph,
            fromModel.styles,
          ) ?? { numId: null }
        break
      }
      case 'paragraph-format': {
        const { paragraphId } = slot
        if (rejected(identities.paragraphReversals.get(paragraphId))) break
        const paragraph = storyParagraph(fromModel, paragraphId)
        const saved = sent.format.paragraphFormats[paragraphId]
        if (!paragraph || !saved) break
        const before = paragraphFormatOf(paragraph)
        const inverse = reversalParagraphFormat(
          snapshot.format.paragraphFormats[paragraphId],
          before,
          saved,
        )
        const target = savedId(paragraphId)
        if (
          !sameParagraphFormat(
            inverse,
            reversalParagraphFormat(saved, before, saved),
          ) &&
          isStored(target)
        )
          next.format.paragraphFormats[target] = inverse
        break
      }
      case 'section': {
        const inverse = sectionReversal(fromModel, sent.format.section)
        if (inverse) next.format.section = inverse
        break
      }
      case 'structure': {
        if (snapshot.structures.some((item) => item.id === slot.id)) break
        if (slot.structureKind !== 'image-size') {
          if (STRUCTURE_KIND_REMOVABLE[slot.structureKind]) return null
          break
        }
        const saved = sent.structures.find((item) => item.id === slot.id)
        if (saved?.kind !== 'image-size') break
        const original = pictureFrameOf(fromModel, saved)
        if (!original) break
        const widthPx = Math.round(original.widthPx)
        const heightPx = Math.round(original.heightPx)
        if (
          (widthPx !== saved.widthPx || heightPx !== saved.heightPx) &&
          !next.structures.some(
            (item) => item.kind === 'image-size' && item.runId === saved.runId,
          )
        )
          next.structures.push({
            id: saved.id,
            kind: 'image-size',
            paragraphId: saved.paragraphId,
            runId: saved.runId,
            widthPx,
            heightPx,
          })
      }
    }
  }
  const { state } = remapLiveDraftState(next, baseline)
  const translated = {
    ...state,
    drafts: { ...state.drafts, ...stored.drafts },
    deletedParagraphIds: [
      ...state.deletedParagraphIds,
      ...stored.deletedParagraphIds,
    ],
    format: {
      ...state.format,
      emphasis: emphasis.reduce(mergeEmphasis, state.format.emphasis),
    },
  }
  const settled = settleDraftState(
    translated,
    snapshot,
    baseline,
    savedParagraphIds(identities),
  )
  return settled.kept ? settled.state : null
}

export function restoreDeleted(
  next: DraftState,
  paragraphId: string,
  baseline: SaveBaseline,
  identities: SavedIdentities,
  live: Pick<DraftState, 'drafts' | 'extraRuns'>,
): boolean {
  const reversal = identities.paragraphReversals.get(paragraphId)
  if (reversal) {
    addTrackedRejection(next, reversal)
    return true
  }
  const restored = restoreInsert(
    baseline,
    paragraphId,
    identities.restoredAnchors.get(paragraphId),
    identities.restoredBeforeAnchors.get(paragraphId),
    live,
  )
  if (!restored) return false
  delete next.extraRuns[paragraphId]
  next.inserts.push(restored)
  const style = storyParagraph(baseline.fromModel, paragraphId)?.styleId
  if (style) next.format.paragraphStyles[restored.clientId] = style
  return true
}
