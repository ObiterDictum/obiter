import { vi } from '../../../../../scripts/test/vitest-compat'
import type {
  DocumentEditOperation,
  DocumentModelWire,
} from '@obiter/contracts'
import {
  applyDocumentEdits,
  applyTrackedChangeDecisions,
  buildVersionLineage,
  canonicaliseParagraphIdentities,
  createLineageRecorder,
  createSyntheticDocx,
  parseDocx,
  serialiseDocx,
  writeTrackRevisions,
} from '@scribo/ooxml'
import { ApiError } from '../../api'

export type PersistedParagraph = { runs: Array<{ text: string }> }

function toPersisted(model: DocumentModelWire): PersistedParagraph[] {
  const story = model.stories.find((item) => item.kind === 'document')
  return (story?.paragraphs ?? []).map((item) => ({
    runs: item.runs.map((run) => ({ text: run.text })),
  }))
}

export async function documentServer(
  initial: readonly string[],
  margins?: Parameters<typeof createSyntheticDocx>[1],
) {
  let bytes = await createSyntheticDocx(initial, margins)
  let parsed = await parseDocx(bytes)
  let version = 1
  let paragraphs = toPersisted(parsed.model)

  const apply = async (
    operations: readonly DocumentEditOperation[] = [],
    trackChanges?: boolean,
  ) => {
    const baseVersionId = `ver_${String(version)}`
    const document = await parseDocx(bytes)
    const recorder = createLineageRecorder(document.model)
    const tracking = trackChanges ?? document.model.trackRevisions
    if (operations.length > 0) {
      applyDocumentEdits(
        document,
        operations,
        tracking
          ? { author: 'Lex', date: '2026-09-27T12:00:00.000Z' }
          : undefined,
        recorder,
      )
    }
    if (trackChanges !== undefined) writeTrackRevisions(document, trackChanges)
    const canonical = canonicaliseParagraphIdentities(document)
    const nextVersion = version + 1
    const lineage = buildVersionLineage({
      recorder,
      model: document.model,
      canonicalParagraphIds: canonical,
      baseVersionId,
      versionId: `ver_${String(nextVersion)}`,
      runAddressesReliable: !tracking,
    })
    bytes = await serialiseDocx(document)
    version = nextVersion
    parsed = await parseDocx(bytes)
    paragraphs = toPersisted(parsed.model)
    return {
      documentId: 'doc_1',
      versionId: `ver_${String(version)}`,
      versionNumber: version,
      lineage,
    }
  }
  let lastSave: Promise<void> = Promise.resolve()
  const editAsync = vi.fn(
    (input: {
      operations?: DocumentEditOperation[]
      trackChanges?: boolean
    }) => {
      const result = apply(input.operations ?? [], input.trackChanges)
      lastSave = result.then(() => undefined)
      return result
    },
  )
  const decideAsync = vi.fn(
    async (input: {
      baseVersionId: string
      action: 'accept' | 'reject'
      changeIds: string[]
      removeParagraphIds?: string[]
      trackRevisions?: boolean
    }) => {
      if (input.baseVersionId !== `ver_${String(version)}`) {
        throw new ApiError(
          'conflict_detected',
          'The document has changed since review began.',
          409,
          'req_1',
        )
      }
      const baseVersionId = input.baseVersionId
      const document = await parseDocx(bytes)
      applyTrackedChangeDecisions(
        document,
        input.changeIds,
        input.action,
        input.removeParagraphIds ?? [],
      )
      if (input.trackRevisions !== undefined) {
        writeTrackRevisions(document, input.trackRevisions)
      }
      bytes = await serialiseDocx(document)
      version += 1
      parsed = await parseDocx(bytes)
      paragraphs = toPersisted(parsed.model)
      return {
        documentId: 'doc_1',
        versionId: `ver_${String(version)}`,
        versionNumber: version,
        baseVersionId,
      }
    },
  )
  return {
    editAsync,
    decideAsync,
    apply,
    waitForSave: () => lastSave,
    get paragraphs() {
      return paragraphs
    },
    modelFor: () => ({
      versionId: `ver_${String(version)}`,
      versionNumber: version,
      model: parsed.model,
    }),
  }
}
