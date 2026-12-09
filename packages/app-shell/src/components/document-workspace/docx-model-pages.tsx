import type { PendingRedlines } from '../../document-pending-redlines'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  normaliseEditText,
  type DocumentModelWire,
  type DocumentPresence,
} from '@obiter/contracts'
import { batchParagraphDeletions } from '../../document-edits'
import { FootnoteNavigation } from './footnote-navigation'
import { editingStoryFor } from '../../document-page-layout'
import { pageReferenceMap } from '../../document-page-references'
import type { LaidOutPage } from '../../document-page-engine'
import { documentDefaultFace } from '../../document-page-style'
import type { ParagraphLinkOverlay } from '../../document-structure-overlays'
import type { DocumentRangeRefusal } from '../../document-range-edits'
import { DocumentPage } from './document-page'
import { DocumentModelPage } from './model-view'
import type { ParagraphSelectionRange } from './model-run'
import type { ParagraphSelectionHandlers } from './paragraph-editor'
import type { VerticalCaretColumn } from './paragraph-arrow'
import type { ParagraphWordEdit } from './model-paragraph'
import { useLatestCallback } from './use-latest-callback'
import type { useWorkspaceDrafts } from './use-workspace-drafts'
import type { EditingKind } from './use-editing-story'

const EMPTY_DELETED_IDS: string[] = []
const VIRTUALIZE_PAGE_THRESHOLD = 6
const INITIAL_MOUNTED_PAGES = 3

function pageContainsParagraph(
  laid: LaidOutPage,
  paragraphId: string,
): boolean {
  for (const block of laid.blocks) {
    if (block.type === 'paragraph') {
      if (block.paragraph.id === paragraphId) return true
    } else if (block.type === 'table') {
      for (const row of block.table.rows) {
        for (const cell of row.cells) {
          if (cell.paragraphIds.includes(paragraphId)) return true
        }
      }
    }
  }
  return false
}

export function DocxModelPages({
  model,
  painted,
  pendingRedlines,
  pages,
  zoom,
  view = 'print',
  editingKind,
  selectedParagraphId,
  restoreCaret,
  verticalCaret,
  drafts,
  presence,
  currentUserId,
  imageUrls,
  selectionSegments,
  linkOverlays,
  selectionHandlers,
  selectParagraph,
  setFormatRange,
  mirrorSelection,
  focusParagraph,
  moveCaret,
  reportJoinRefusal,
  onExitMarginEditing,
  onOpenNoteEditing,
}: {
  model: DocumentModelWire
  painted: DocumentModelWire | undefined
  pendingRedlines?: PendingRedlines
  pages: LaidOutPage[]
  zoom: number
  view?: 'print' | 'web'
  editingKind: EditingKind
  selectedParagraphId: string | null
  restoreCaret: { paragraphId: string; offset: number } | null
  verticalCaret: VerticalCaretColumn
  drafts: ReturnType<typeof useWorkspaceDrafts>
  presence: DocumentPresence[]
  currentUserId?: string
  imageUrls: Record<string, string>
  selectionSegments: ReadonlyMap<string, ParagraphSelectionRange>
  linkOverlays?: ReadonlyMap<string, ParagraphLinkOverlay>
  selectionHandlers: ParagraphSelectionHandlers
  selectParagraph: (paragraphId: string, offset?: number) => void
  setFormatRange: (range: { from: number; to: number }) => void
  mirrorSelection: (
    paragraphId: string,
    from: number,
    to: number,
    direction: 'forward' | 'backward',
  ) => void
  focusParagraph: (paragraphId: string) => void
  moveCaret: (paragraphId: string, offset: number) => void
  reportJoinRefusal: (refusal: DocumentRangeRefusal) => void
  onExitMarginEditing: () => void
  onOpenNoteEditing: (paragraphId: string) => void
}) {
  const rendered = painted ?? model
  const marginEditing =
    editingKind === 'document'
      ? undefined
      : editingStoryFor(rendered, editingKind)
  const pageReferences = useMemo(
    () => pageReferenceMap(rendered, pages),
    [rendered, pages],
  )
  const paintedDeletes = useMemo(
    () =>
      drafts.deletedParagraphIds.length === 0
        ? EMPTY_DELETED_IDS
        : [
            ...batchParagraphDeletions(
              model,
              drafts.inserts,
              drafts.deletedParagraphIds,
              drafts.extraRuns,
              drafts.drafts,
            ).applied,
          ],
    [
      model,
      drafts.inserts,
      drafts.deletedParagraphIds,
      drafts.extraRuns,
      drafts.drafts,
    ],
  )
  const shouldVirtualize =
    pages.length > VIRTUALIZE_PAGE_THRESHOLD &&
    typeof IntersectionObserver === 'function'
  const [visiblePages, setVisiblePages] = useState<ReadonlySet<number>>(
    () => new Set([0, 1, 2]),
  )
  const frameNodes = useRef(new Map<number, HTMLDivElement>())
  const observerRef = useRef<IntersectionObserver | null>(null)
  useEffect(() => {
    if (!shouldVirtualize) return
    const observer = new IntersectionObserver(
      (entries) => {
        setVisiblePages((current) => {
          let changed = false
          const next = new Set(current)
          for (const entry of entries) {
            const raw = entry.target.getAttribute('data-page-index')
            if (raw === null) continue
            const idx = Number(raw)
            if (!Number.isInteger(idx)) continue
            if (entry.isIntersecting) {
              if (!next.has(idx)) {
                next.add(idx)
                changed = true
              }
            } else if (next.has(idx)) {
              next.delete(idx)
              changed = true
            }
          }
          return changed ? next : current
        })
      },
      { rootMargin: '2000px 0px' },
    )
    observerRef.current = observer
    for (const node of frameNodes.current.values()) {
      observer.observe(node)
    }
    return () => {
      observer.disconnect()
      observerRef.current = null
    }
  }, [shouldVirtualize, pages.length])
  const setFrameNode = useCallback(
    (index: number, node: HTMLDivElement | null) => {
      const existing = frameNodes.current.get(index)
      if (existing && existing !== node) {
        observerRef.current?.unobserve(existing)
        frameNodes.current.delete(index)
      }
      if (node) {
        frameNodes.current.set(index, node)
        observerRef.current?.observe(node)
      }
    },
    [],
  )
  const pinnedPages = useMemo(() => {
    if (!shouldVirtualize) return null
    const pinned = new Set<number>()
    for (let i = 0; i < Math.min(INITIAL_MOUNTED_PAGES, pages.length); i += 1) {
      pinned.add(i)
    }
    const targetIds = new Set<string>()
    if (selectedParagraphId) targetIds.add(selectedParagraphId)
    if (restoreCaret?.paragraphId) targetIds.add(restoreCaret.paragraphId)
    for (const id of selectionSegments.keys()) targetIds.add(id)
    if (targetIds.size > 0) {
      for (let i = 0; i < pages.length; i += 1) {
        const laid = pages[i]
        if (!laid) continue
        for (const id of targetIds) {
          if (pageContainsParagraph(laid, id)) {
            pinned.add(i)
            break
          }
        }
      }
    }
    return pinned
  }, [
    shouldVirtualize,
    pages,
    selectedParagraphId,
    restoreCaret?.paragraphId,
    selectionSegments,
  ])
  const fontFamily = useMemo(
    () => documentDefaultFace(model.styles).fontFamily,
    [model.styles],
  )
  const select = useLatestCallback(selectParagraph)
  const focus = useLatestCallback(focusParagraph)
  const move = useLatestCallback(moveCaret)
  const selectText = useLatestCallback(
    (
      paragraphId: string,
      from: number,
      to: number,
      direction: 'forward' | 'backward',
    ) => {
      setFormatRange({ from, to })
      mirrorSelection(paragraphId, from, to, direction)
    },
  )
  const changeRunText = useLatestCallback((runId: string, text: string) => {
    drafts.setDrafts((current) => ({
      ...current,
      [runId]: normaliseEditText(text),
    }))
  })
  const changeInsertText = useLatestCallback(
    (clientId: string, text: string) => {
      drafts.setInserts((current) =>
        current.map((item) =>
          item.clientId === clientId
            ? { ...item, text: normaliseEditText(text) }
            : item,
        ),
      )
    },
  )
  const insertParagraph = useLatestCallback((afterParagraphId: string) => {
    selectParagraph(drafts.insertAfter(afterParagraphId), 0)
  })
  const deleteParagraph = useLatestCallback((paragraphId: string) => {
    const { selectId } = drafts.deleteParagraph(paragraphId)
    if (selectId) selectParagraph(selectId)
  })
  const wordEdit = useLatestCallback((edit: ParagraphWordEdit) => {
    const outcome = drafts.handleWordEdit(model, edit)
    if (outcome?.status === 'applied') {
      selectParagraph(outcome.caret.paragraphId, outcome.caret.offset)
    } else if (outcome?.status === 'refused') {
      reportJoinRefusal(outcome.refusal)
    }
  })
  return (
    <FootnoteNavigation
      model={rendered}
      onOpen={onOpenNoteEditing}
      onClose={onExitMarginEditing}
    >
      {pages.map((laid, index) => {
        const mounted =
          !shouldVirtualize ||
          visiblePages.has(index) ||
          (pinnedPages?.has(index) ?? false)
        return (
          <DocumentPage
            key={`page-${index + 1}`}
            pageIndex={index}
            frameRef={
              shouldVirtualize ? (node) => setFrameNode(index, node) : undefined
            }
            zoom={zoom}
            width={laid.box.widthPx}
            height={
              view === 'web'
                ? Math.max(laid.contentPx ?? 0, 240)
                : laid.box.heightPx
            }
            fontFamily={fontFamily}
            chromeless={view === 'web'}
          >
            {mounted ? (
              <DocumentModelPage
                pendingRedlines={pendingRedlines}
                model={rendered}
                marginEditing={marginEditing}
                chromeless={view === 'web'}
                onExitMarginEditing={onExitMarginEditing}
                onOpenNoteEditing={onOpenNoteEditing}
                pageNumber={index + 1}
                pageReferences={pageReferences}
                pageBlocks={laid.blocks}
                pageFloats={laid.floats}
                pageTextBoxes={laid.textBoxes}
                pageLayout={laid}
                selectedParagraphId={selectedParagraphId}
                onSelectParagraph={select}
                onTextSelection={selectText}
                selectionSegments={selectionSegments}
                linkOverlays={linkOverlays}
                selectionHandlers={selectionHandlers}
                picture={drafts.picture.interaction}
                onFocusParagraph={focus}
                onMoveCaret={move}
                drafts={drafts.drafts}
                emphasis={drafts.format.emphasis}
                onRunTextChange={changeRunText}
                editing
                presence={presence}
                currentUserId={currentUserId}
                inserts={drafts.inserts}
                deletedParagraphIds={paintedDeletes}
                extraRuns={drafts.extraRuns}
                imageUrls={imageUrls}
                onInsertTextChange={changeInsertText}
                onInsertParagraph={insertParagraph}
                onDeleteParagraph={deleteParagraph}
                onWordEdit={wordEdit}
                restoreCaret={restoreCaret}
                verticalCaret={verticalCaret}
              />
            ) : null}
          </DocumentPage>
        )
      })}
    </FootnoteNavigation>
  )
}
