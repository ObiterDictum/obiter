import { memo, useLayoutEffect, useState } from 'react'
import type { CitationStyle } from '../../document-preferences'
import type { DocumentVersionRecord } from '../../documents'
import type {
  DocumentFindToolbar,
  DocumentFormatToolbar,
  DocumentMarkingsToolbar,
} from './ribbon-types'
import type { EditorChromeProps } from './editor-commands'
import type { InsertRibbonProps } from './use-insert-ribbon'
import type { ChromeSave, DocumentSave } from './use-document-save'
import type { ChromeDrafts, WorkspaceDrafts } from './use-workspace-drafts'
import type { useWorkspacePanels } from './use-workspace-panels'
import type { ChangeReview } from './use-change-review'
import type { documentExportHandlers } from './document-workspace-export'
import { untrackedDraftPending } from '../../document-untracked-edits'
import { documentClipboardToolbar } from './use-workspace-clipboard'
import { changeReviewToolbar } from './change-review-toolbar'
import { editorMenus } from './editor-commands'
import { EditorRibbon } from './editor-ribbon'
import { useToolbarLayout } from './toolbar-layout'
import { EditorFindBar } from './editor-find-bar'
import { EditorCommandPalette } from './editor-command-palette'
import { EditorFormattingPanel } from './editor-formatting-panel'
import { EditorSelectionToolbar } from './editor-selection-toolbar'
import { PictureSizeToolbar } from './picture-size-toolbar'
import { InsertTableDialog } from './insert-table-dialog'
import { InsertLinkDialog } from './insert-link-dialog'
import { InsertCrossReferenceDialog } from './insert-cross-reference-dialog'
import { InsertAuthorityDialog } from './insert-authority-dialog'
import { PendingCitationBar } from './pending-citation-bar'
import { usePendingCitation } from './use-pending-citation'
import { WorkspaceBanners } from './workspace-banners'
import { WorkspaceRibbon } from './workspace-chrome'
import { useVerificationWorkspace } from '../verification/verification-context'
import { verifyStatus } from './document-verify-status'
import { useLatestCallback } from './use-latest-callback'
import { workspaceDataEqual } from './workspace-data-equal'

type DocumentExportHandlers = ReturnType<typeof documentExportHandlers>

function sentenceCase(availability: {
  available: boolean
  reason?: string
}): string {
  const reason = availability.available ? '' : (availability.reason ?? '')
  return reason.charAt(0).toUpperCase() + reason.slice(1)
}
type WorkspacePanels = ReturnType<typeof useWorkspacePanels>

type DocxWorkspaceChromeProps = {
  props: EditorChromeProps
  save: ChromeSave
  drafts: ChromeDrafts
  remoteChange: boolean
  transientNotices: readonly string[]
  selectionNoticeVisible?: boolean
  selectionNotice: string
  onReload: () => void
  requests: { find: number; palette: number; formatting: number }
  selectionActive: boolean
  onCommentSelection: () => void
  citation: ReturnType<typeof usePendingCitation>
  citationCanInsert: boolean
  versions: DocumentVersionRecord[]
}

function DocxWorkspaceChromeInner({
  props,
  save,
  drafts,
  remoteChange,
  transientNotices,
  selectionNoticeVisible,
  selectionNotice,
  onReload,
  requests,
  selectionActive,
  onCommentSelection,
  citation,
  citationCanInsert,
  versions,
}: DocxWorkspaceChromeProps) {
  const [formattingOpen, setFormattingOpen] = useState(false)
  const [formattingAnchor, setFormattingAnchor] = useState<HTMLElement | null>(
    null,
  )
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [findOpen, setFindOpen] = useState(false)
  const [tableOpen, setTableOpen] = useState(false)
  const [linkOpen, setLinkOpen] = useState(false)
  const [crossReferenceOpen, setCrossReferenceOpen] = useState(false)
  const [authorityOpen, setAuthorityOpen] = useState(false)
  const openFormatting = (anchor: HTMLElement | null) => {
    setFormattingAnchor(anchor)
    setFormattingOpen((open) => !open)
  }
  useLayoutEffect(() => {
    if (requests.formatting === 0) return
    setFormattingAnchor(
      document.querySelector<HTMLElement>('[data-editor-toolbar]'),
    )
    setFormattingOpen(true)
  }, [requests.formatting])
  useLayoutEffect(() => {
    if (requests.find > 0) setFindOpen(true)
  }, [requests.find])
  useLayoutEffect(() => {
    if (requests.palette > 0) setPaletteOpen(true)
  }, [requests.palette])
  useLayoutEffect(() => {
    if (findOpen) document.getElementById('document-find')?.focus()
  }, [findOpen])

  const verification = useVerificationWorkspace()
  const chip =
    verification && !verification.runsPending && !verification.runsError
      ? verifyStatus(verification, versions)
      : null
  const verify = verification
    ? {
        available: verification.startAvailability.available,
        reason: sentenceCase(verification.startAvailability),
        pending: verification.startPending,
        label: verification.runsPending
          ? 'Checking…'
          : verification.runsError
            ? 'Verification unavailable'
            : chip?.label,
        detail: chip?.detail,
        onCheck: () => {
          props.onOpenVerify?.()
          verification.startRun()
        },
      }
    : props.verify
  const openToolbarFormatting = useLatestCallback(() =>
    openFormatting(
      document.querySelector<HTMLElement>('[data-editor-toolbar]'),
    ),
  )
  const [toolbarLayout, setToolbarLayout] = useToolbarLayout()
  const actions = {
    toolbarLayout,
    onToolbarLayout: setToolbarLayout,
    openFormatting: openToolbarFormatting,
    openFind: () => setFindOpen(true),
    openPalette: () => setPaletteOpen(true),
    openTable: () => setTableOpen(true),
    openLink: () => setLinkOpen(true),
    openCrossReference: () => setCrossReferenceOpen(true),
    openAuthority: () => setAuthorityOpen(true),
    closeStory: props.structure.onCloseStory,
  }
  const menued: EditorChromeProps = {
    ...props,
    verify,
    onOpenVerify: verification
      ? () => {
          props.onOpenVerify?.()
          verification.revealStart()
        }
      : props.onOpenVerify,
  }
  const menus = editorMenus(menued, actions)
  const openPalette = useLatestCallback(() => setPaletteOpen(true))
  return (
    <WorkspaceRibbon>
      <EditorRibbon
        menus={menus}
        props={menued}
        onOpenPalette={openPalette}
        layout={toolbarLayout}
        onLayout={setToolbarLayout}
      />
      {citation.text === null ? null : (
        <PendingCitationBar
          citation={citation.text}
          canInsert={citationCanInsert}
          onInsert={citation.insertCitation}
          onCancel={citation.cancelCitation}
        />
      )}
      {findOpen && props.find ? (
        <EditorFindBar find={props.find} onClose={() => setFindOpen(false)} />
      ) : null}
      <WorkspaceBanners
        save={save}
        drafts={drafts}
        remoteChange={remoteChange}
        transientNotices={transientNotices}
        selectionNoticeVisible={selectionNoticeVisible}
        selectionNotice={selectionNotice}
        onReload={onReload}
      />
      <EditorFormattingPanel
        open={formattingOpen}
        onOpenChange={setFormattingOpen}
        anchor={formattingAnchor}
        format={props.format}
        markings={props.markings}
      />
      <EditorCommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        menus={menus}
      />
      <PictureSizeToolbar control={props.picture} />
      <EditorSelectionToolbar
        visible={selectionActive && props.canEdit}
        format={props.format}
        canComment
        onComment={onCommentSelection}
        onCite={actions.openAuthority}
      />

      {props.structure.picturePicker}
      <InsertTableDialog
        open={tableOpen}
        onOpenChange={setTableOpen}
        onInsert={(rows, columns) =>
          props.structure.onInsertTable(rows, columns)
        }
      />
      <InsertLinkDialog
        open={linkOpen}
        onOpenChange={setLinkOpen}
        onInsert={(target) =>
          props.structure.onInsertLink(target) ?? {
            inserted: false,
            reason: 'The document is still loading.',
          }
        }
      />
      <InsertCrossReferenceDialog
        open={crossReferenceOpen}
        onOpenChange={setCrossReferenceOpen}
        targets={props.structure.crossReferenceTargets}
        onInsert={(targetParagraphId) =>
          props.structure.onInsertCrossReference(targetParagraphId) ?? {
            inserted: false,
            reason: 'The document is still loading.',
          }
        }
      />
      <InsertAuthorityDialog
        open={authorityOpen}
        onOpenChange={setAuthorityOpen}
        disabled={!props.canInsertAuthority}
        citationStyle={props.citationStyle}
        onInsert={props.onInsertAuthorityText}
      />
    </WorkspaceRibbon>
  )
}

export const DocxWorkspaceChrome = memo(
  DocxWorkspaceChromeInner,
  workspaceDataEqual,
)

export type DocxChromeProps = EditorChromeProps

export function docxWorkspaceChrome({
  save,
  drafts,
  trackChanges,
  zoom,
  panels,
  commentCount,
  changeCount,
  insert,
  onInsertAuthorityText,
  canInsertAuthority,
  citationStyle,
  onCitationStyle,
  setZoom,
  exports,
  print,
  undo,
  redo,
  selectedParagraphId,
  selectParagraph,
  deleteParagraphReason,
  format,
  selectionActive,
  onCopy,
  onCut,
  onPaste,
  find,
  changeReview,
  markings,
  view,
  onView,
  rulerOn,
  onToggleRuler,
  navOpen,
  onToggleNavPane,
  spelling,
  onToggleSpelling,
  onOpenVerify,
  infoOpen,
  onToggleInfo,
  onOpenCompare,
}: {
  save: DocumentSave
  drafts: WorkspaceDrafts
  trackChanges: boolean
  zoom: number
  panels: WorkspacePanels
  commentCount: number
  changeCount: number
  insert: InsertRibbonProps
  onInsertAuthorityText: (citation: string) => void
  canInsertAuthority: boolean
  citationStyle: CitationStyle
  onCitationStyle?: (style: CitationStyle) => void
  setZoom: (next: number) => void
  exports: DocumentExportHandlers
  print: () => void
  undo: () => void
  redo: () => void
  selectedParagraphId: string | null
  selectParagraph: (paragraphId: string, offset?: number) => void
  deleteParagraphReason?: string
  format?: DocumentFormatToolbar
  selectionActive: boolean
  onCopy: () => void
  onCut: () => void
  onPaste: () => void
  find?: DocumentFindToolbar
  changeReview: ChangeReview
  markings?: DocumentMarkingsToolbar
  view: 'print' | 'web'
  onView: (view: 'print' | 'web') => void
  rulerOn: boolean
  onToggleRuler: () => void
  navOpen: boolean
  onToggleNavPane: () => void
  spelling: boolean
  onToggleSpelling: () => void
  onOpenVerify: () => void
  infoOpen: boolean
  onToggleInfo?: () => void
  onOpenCompare?: () => void
}): DocxChromeProps {
  return {
    trackChanges,
    zoom,
    commentsOpen: panels.tabs.shown === 'comments',
    changesOpen: panels.active === 'review',
    authoritiesOpen: panels.active === 'authorities',
    infoOpen,
    commentCount,
    changeCount,
    canEdit: true,
    ...insert,
    canUndo: drafts.canUndo,
    canRedo: drafts.canRedo,
    onToggleComments: () => panels.tabs.toggle('comments'),
    onToggleChanges: () => panels.toggle('review'),
    onToggleAuthorities: () => panels.toggle('authorities'),
    onToggleInfo,
    onOpenCompare,
    onInsertAuthorityText,
    canInsertAuthority,
    onOpenVerify,
    citationStyle,
    onCitationStyle,
    legalChecks: panels.tabs.available
      ? {
          open: panels.tabs.shown === 'checks' ? panels.tabs.checksFocus : null,
          onOpen: panels.tabs.openLegalChecks,
        }
      : undefined,
    onToggleTrackChanges: () => {
      const next = !trackChanges
      const apply = () => {
        if (!next || !untrackedDraftPending(drafts.latestState())) {
          drafts.setTrackChangesFlip(next)
          return
        }
        void save.flushSave().then((clean) => {
          if (!clean) return
          drafts.setTrackChangesFlip(true)
          void save.flushSave()
        })
      }
      if (next && insert.imageReadPending) {
        void insert.whenImageReadsIdle().then(apply)
        return
      }
      apply()
    },
    onZoom: setZoom,
    onExportText: exports.onExportText,
    onExportShareSafe: exports.onExportShareSafe,
    onPrint: print,
    onUndo: undo,
    onRedo: redo,
    onInsertParagraph: () => {
      if (!selectedParagraphId) return
      selectParagraph(drafts.insertAfter(selectedParagraphId), 0)
    },
    onDeleteParagraph: () => {
      if (!selectedParagraphId) return
      const { selectId } = drafts.deleteParagraph(selectedParagraphId)
      if (selectId) selectParagraph(selectId)
    },
    deleteParagraphReason,
    onSave: save.save,
    canSave:
      save.dirty &&
      !save.saving &&
      save.saveState.status !== 'blocked' &&
      !insert.imageReadPending,
    saveReason: save.saving
      ? 'The save is still running.'
      : save.saveState.status === 'blocked'
        ? 'The edit history needs a reload before saving.'
        : insert.imageReadPending && save.dirty
          ? 'Wait for the picture to finish reading.'
          : 'There are no unsaved changes.',
    format,
    picture: drafts.picture.control,
    clipboard: documentClipboardToolbar({
      editable: true,
      selectionActive,
      onCopy,
      onCut,
      onPaste,
    }),
    find,
    review: changeReviewToolbar(changeReview),
    markings,
    view,
    onView,
    rulerOn,
    onToggleRuler,
    navOpen,
    onToggleNavPane,
    spelling,
    onToggleSpelling,
  }
}
