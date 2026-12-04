import {
  pendingCellInsert,
  savedCellAnchor,
  type PendingCellInsert,
} from '../../document-pending-cell-map'
import { pendingTableChange } from '../../document-pending-table'
import { storyTables } from '../../document-page-tables'
import { foldTableStructure } from '../../document-table-structure-fold'
import { OoxmlError } from '@obiter/ooxml'
import { useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { DocumentModelWire, DocumentTextRunWire } from '@obiter/contracts'
import { useLatestHandlers } from './use-latest-callback'

import { documentBreakToolbar } from '../../document-break-toolbar'
import type { BreakDraft } from '../../document-edits'
import type { FormatDrafts, FormatTarget } from '../../document-format-edits'
import type { LocalInsert } from '../../document-story-flow'
import { documentStory } from '../../document-model-text'
import { marginStories } from '../../document-page-layout'
import {
  documentStructureToolbar,
  storyTableCellIds,
  type DeferredStructuralAnchor,
  type StructuralInsertOutcome,
} from '../../document-structure-toolbar'
import { readImageInsert } from '../../document-image-inserts'
import type { TableOfAuthoritiesFacts } from '../../document-legal-toolbar'
import type { StructuralDraft } from '../../document-structural-drafts'
import type { DocumentStructureToolbar } from './ribbon-types'

export type InsertRibbonProps = {
  onPageBreak: () => void
  onSectionBreak: () => void
  breakUnavailable?: string
  imageReadPending: boolean
  whenImageReadsIdle: () => Promise<void>
  structure: DocumentStructureToolbar & { picturePicker: ReactNode }
}

export function useInsertRibbon(
  model: DocumentModelWire | undefined,
  painted: DocumentModelWire | undefined,
  caret: FormatTarget,
  offset: number | null,
  trackChanges: boolean,
  margin: {
    editingKind: 'document' | 'header' | 'footer' | 'footnotes'
    onOpen: (kind: 'header' | 'footer' | 'footnotes', selectId?: string) => void
    onClose: () => void
  },
  drafts: {
    deletedParagraphIds: ReadonlySet<string>
    drafts: Record<string, string>
    extraRuns: Record<string, DocumentTextRunWire[]>
    format: FormatDrafts
    breaks: BreakDraft[]
    inserts: LocalInsert[]
    structures: StructuralDraft[]
    setBreaks: (update: (current: BreakDraft[]) => BreakDraft[]) => void
    setStructures: (
      update: (current: StructuralDraft[]) => StructuralDraft[],
    ) => void
  },
  toaFacts: TableOfAuthoritiesFacts,
  onImageError: (message: string) => void,
  flushSave?: () => Promise<boolean>,
): InsertRibbonProps {
  const pictureInput = useRef<HTMLInputElement>(null)
  const imageReadCount = useRef(0)
  const imageReadWaiters = useRef(new Set<() => void>())
  const [imageReadPending, setImageReadPending] = useState(false)
  function beginImageRead() {
    imageReadCount.current += 1
    setImageReadPending(true)
  }
  function endImageRead() {
    imageReadCount.current -= 1
    if (imageReadCount.current > 0) return
    setImageReadPending(false)
    for (const resolve of imageReadWaiters.current) resolve()
    imageReadWaiters.current.clear()
  }
  function whenImageReadsIdle() {
    return imageReadCount.current === 0
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          imageReadWaiters.current.add(resolve)
        })
  }
  const cellParagraphIds = useMemo(
    () =>
      storyTableCellIds(
        painted
          ? documentStory(painted)
          : model
            ? documentStory(model)
            : undefined,
      ),
    [painted, model],
  )
  const baselineIds = new Set(
    model?.stories.flatMap((item) => item.paragraphs.map((p) => p.id)),
  )
  const pendingCellText = [...cellParagraphIds].some(
    (id) => !baselineIds.has(id) && Boolean(drafts.extraRuns[id]?.length),
  )
  const pendingCellUnavailable = pendingCellText
    ? 'Save text in new table cells before changing table structure'
    : undefined
  const paragraphId = (caret.kind === 'caret' && caret.paragraphId) || null
  const pendingInsert = useMemo(
    () =>
      trackChanges
        ? undefined
        : pendingCellInsert(model, painted, drafts.structures, paragraphId),
    [model, painted, drafts.structures, paragraphId, trackChanges],
  )
  const latestModel = useRef(model)
  latestModel.current = model
  async function flushPendingCellInsert(
    pending: PendingCellInsert,
    at: number,
    run: (anchor: DeferredStructuralAnchor) => StructuralInsertOutcome,
  ) {
    if (!flushSave) {
      onImageError('Save the new table before inserting into it.')
      return
    }
    if (!(await flushSave())) {
      onImageError('The new table could not be saved, so nothing was inserted.')
      return
    }
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const current = latestModel.current
      const anchor = current ? savedCellAnchor(current, pending) : undefined
      if (anchor) {
        const outcome = run({ paragraphId: anchor.paragraphId, offset: at })
        if (!outcome.inserted) onImageError(outcome.reason)
        return
      }
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    onImageError('The new table cell could not be found after saving.')
  }
  const selectionActive = caret.kind === 'selection'
  const selectionRange =
    caret.kind === 'selection' && caret.ranges.length === 1
      ? (caret.ranges[0] ?? null)
      : null
  const headerUnavailable =
    model && marginStories(model, 'header').length === 0
      ? 'This document has no header part'
      : undefined
  const footerUnavailable =
    model && marginStories(model, 'footer').length === 0
      ? 'This document has no footer part'
      : undefined
  const structure = useLatestHandlers(
    documentStructureToolbar({
      paragraphId,
      model,
      painted,
      cellParagraphIds,
      offset,
      selectionActive,
      selectionRange,
      deletedParagraphIds: drafts.deletedParagraphIds,
      trackChanges,
      structures: drafts.structures,
      drafts: drafts.drafts,
      extraRuns: drafts.extraRuns,
      format: drafts.format,
      breaks: drafts.breaks,
      inserts: drafts.inserts,
      setStructures: drafts.setStructures,
      toaFacts,
    }),
  )
  return {
    imageReadPending,
    whenImageReadsIdle,
    ...documentBreakToolbar({
      paragraphId,
      model: painted ?? model,
      offset,
      selectionActive,
      trackChanges,
      setBreaks: drafts.setBreaks,
    }),
    structure: {
      caretInTable: Boolean(paragraphId && cellParagraphIds.has(paragraphId)),
      tableStructureUnavailable: trackChanges
        ? 'Table structure changes are not recorded as tracked changes'
        : !paragraphId || !cellParagraphIds.has(paragraphId)
          ? 'Place the cursor in a table cell'
          : pendingCellUnavailable,
      onTableStructure: (operation) => {
        const targetId = operation.paragraphId || paragraphId
        if (trackChanges || !targetId || !cellParagraphIds.has(targetId)) return
        if (pendingCellUnavailable) {
          onImageError(pendingCellUnavailable)
          return
        }
        const story = (painted ?? model)?.stories.find(
          (item) => item.kind === 'document',
        )
        if (!story) return
        try {
          foldTableStructure(
            [...story.preservedXmlFragments],
            [...story.paragraphs],
            { ...operation, paragraphId: targetId },
            () => crypto.randomUUID().replaceAll('-', '').slice(0, 8),
          )
        } catch (error) {
          if (!(error instanceof OoxmlError)) throw error
          onImageError(error.message)
          return
        }
        if (model) {
          const pending = pendingTableChange(model, drafts.structures, {
            ...operation,
            paragraphId: targetId,
          })
          if (pending) {
            drafts.setStructures(() => pending)
            return
          }
        }
        const table = storyTables(story).find((item) =>
          item.paragraphIds.includes(targetId),
        )
        const anchorId = table?.paragraphIds.find((id) => baselineIds.has(id))
        if (!table || !anchorId) return
        const rowIndex = table.rows.findIndex((row) =>
          row.cells.some((cell) => cell.paragraphIds.includes(targetId)),
        )
        const columnIndex = table.rows[rowIndex]?.cells.findIndex((cell) =>
          cell.paragraphIds.includes(targetId),
        )
        drafts.setStructures((current) => [
          ...current,
          {
            id: crypto.randomUUID(),
            kind: 'table-structure',
            paragraphId: anchorId,
            operation: {
              ...operation,
              paragraphId: anchorId,
              rowIndex,
              columnIndex,
            },
          },
        ])
      },
      tableUnavailable: structure.tableUnavailable,
      pictureUnavailable: structure.pictureUnavailable,
      linkUnavailable: structure.linkUnavailable,
      crossReferenceUnavailable: structure.crossReferenceUnavailable,
      crossReferenceTargets: structure.crossReferenceTargets,
      definedTermUnavailable: structure.definedTermUnavailable,
      pageNumberUnavailable: structure.pageNumberUnavailable,
      footnoteUnavailable: structure.footnoteUnavailable,
      tableOfContentsUnavailable: structure.tableOfContentsUnavailable,
      tableOfAuthoritiesUnavailable: structure.tableOfAuthoritiesUnavailable,
      tableOfAuthoritiesUpdateUnavailable:
        structure.tableOfAuthoritiesUpdateUnavailable,
      editingStoryKind:
        margin.editingKind === 'document' ? undefined : margin.editingKind,
      headerUnavailable,
      footerUnavailable,
      onOpenStory: margin.onOpen,
      onCloseStory: margin.onClose,
      onInsertTable: (rows, columns) => structure.insertTable(rows, columns),
      onInsertLink: (target) => structure.insertLink(target),
      onInsertCrossReference: (targetParagraphId) => {
        if (pendingInsert && offset != null) {
          void flushPendingCellInsert(pendingInsert, offset, (anchor) =>
            structure.insertCrossReference(targetParagraphId, anchor),
          )
          return { inserted: true }
        }
        return structure.insertCrossReference(targetParagraphId)
      },
      onMarkDefinedTerm: () => {
        const outcome = structure.markDefinedTerm()
        if (!outcome.inserted) onImageError(outcome.reason)
      },
      onInsertPageNumber: () => {
        if (pendingInsert && offset != null) {
          void flushPendingCellInsert(pendingInsert, offset, (anchor) =>
            structure.insertPageNumber(anchor),
          )
          return
        }
        const outcome = structure.insertPageNumber()
        if (!outcome.inserted) onImageError(outcome.reason)
      },
      onInsertTableOfContents: () => {
        const outcome = structure.insertTableOfContents()
        if (!outcome.inserted) onImageError(outcome.reason)
      },
      onInsertTableOfAuthorities: () => {
        const outcome = structure.insertTableOfAuthorities()
        if (!outcome.inserted) onImageError(outcome.reason)
      },
      onUpdateTableOfAuthorities: () => {
        const outcome = structure.updateTableOfAuthorities()
        if (!outcome.inserted) onImageError(outcome.reason)
      },
      onInsertFootnote: () => {
        if (pendingInsert && offset != null) {
          void flushPendingCellInsert(pendingInsert, offset, (anchor) => {
            const outcome = structure.insertFootnote(anchor)
            if (outcome.inserted) {
              margin.onOpen('footnotes', outcome.noteParagraphId)
            }
            return outcome
          })
          return
        }
        const outcome = structure.insertFootnote()
        if (!outcome.inserted) {
          onImageError(outcome.reason)
          return
        }
        margin.onOpen('footnotes', outcome.noteParagraphId)
      },
      onInsertPicture: () => pictureInput.current?.click(),
      picturePicker: (
        <input
          ref={pictureInput}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/bmp"
          className="hidden"
          aria-label="Insert picture"
          tabIndex={-1}
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            beginImageRead()
            void (async () => {
              try {
                const result = await readImageInsert(file)
                if ('error' in result) {
                  onImageError(result.error)
                  return
                }
                if (pendingInsert && offset != null) {
                  void flushPendingCellInsert(pendingInsert, offset, (anchor) =>
                    structure.insertImage(result, anchor),
                  )
                } else {
                  const outcome = structure.insertImage(result)
                  if (!outcome.inserted) onImageError(outcome.reason)
                }
              } catch {
                onImageError('That image could not be read.')
              } finally {
                endImageRead()
              }
            })()
          }}
        />
      ),
    },
  }
}
