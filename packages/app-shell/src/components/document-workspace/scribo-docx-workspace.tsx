import '@scribo/react/editor.css'
import './scribo-workspace.css'
import { useMemo, useState } from 'react'
import type { DocumentModelResponse } from '@obiter/contracts'
import { ApiError } from '../../api'
import { useScriboDrafts } from './use-scribo-drafts'
import { ScriboEditor } from '@scribo/react'
import { emptyDraftState } from '../../document-draft-state'
import { documentWorkspaceKeyDown } from '../../document-workspace-keys'
import { cleanView } from './scribo-clean-view'
import { useScriboReview } from './use-scribo-review'
import { useCurrentUser } from '../../current-user'
import { extractAuthorities } from '../../document-authorities'
import { checkCrossReferences } from '../../document-cross-reference-check'
import { checkDefinedTerms } from '../../document-defined-terms'
import {
  useDocumentComments,
  useDocumentModel,
  useEditDocument,
} from '../../document-workspace-api'
import { RightSlotHiddenTab, useRightSlotTarget } from '../../right-slot-portal'
import { useMediaQuery } from '../../use-media-query'
import { usePublishDocumentDirty } from './document-draft-status'
import {
  DocumentTabsNotices,
  checksLoad,
  DocxRightSlotTabs,
} from './document-right-slot'
import { useWorkspaceComments } from './use-workspace-comments'
import {
  DocumentLoadError,
  LoadingBlock,
  WorkspaceShell,
  type DocumentWorkspaceLayout,
} from './workspace-chrome'
import { itemChangeIds } from './review-items'
import {
  reviewCommentMarks,
  reviewNavigation,
  scriboReviewCounts,
  scriboReviewRows,
  type ScriboReviewRow,
} from './scribo-review-model'
import { ActiveChangeOutline } from './active-change-outline'
import { BulkDecisionDialog } from './bulk-decision-dialog'
import { ScriboReviewPanel } from './scribo-review-panel'
import {
  ScriboHiddenChangesWarning,
  ScriboWorkspaceNotices,
  scriboCommentReason,
  scriboEditorSaveState,
} from './scribo-workspace-notices'
import { scriboReviewTools } from './scribo-review-tools'

export function ScriboDocxWorkspace({
  documentId,
  matterId,
  filename,
  layout = 'page',
  readOnly = false,
}: {
  documentId: string
  matterId: string
  filename: string
  layout?: DocumentWorkspaceLayout
  readOnly?: boolean
}) {
  const modelQuery = useDocumentModel(documentId)
  const { data: me } = useCurrentUser()
  const loaded = modelQuery.data
  return (
    <WorkspaceShell layout={layout}>
      {!modelQuery.isLoading && !loaded ? (
        <>
          <DocumentTabsNotices notice={{ kind: 'unavailable' }} />
          <DocumentLoadError
            error={modelQuery.error}
            onRetry={() => void modelQuery.refetch()}
          />
        </>
      ) : loaded && me?.organisation ? (
        <ScriboSession
          key={JSON.stringify([me.organisation.id, me.user.id, documentId])}
          userId={me.user.id}
          organisationId={me.organisation.id}
          reload={() => void modelQuery.refetch()}
          documentId={documentId}
          matterId={matterId}
          filename={filename}
          latest={loaded}
          readOnly={readOnly}
          modelError={{ isError: modelQuery.isError, error: modelQuery.error }}
        />
      ) : (
        <>
          <DocumentTabsNotices notice={{ kind: 'loading' }} />
          <LoadingBlock label="Loading document model" />
        </>
      )}
    </WorkspaceShell>
  )
}

function ScriboSession({
  documentId,
  matterId,
  filename,
  latest,
  userId,
  organisationId,
  reload,
  readOnly,
  modelError,
}: {
  documentId: string
  matterId: string
  filename: string
  latest: DocumentModelResponse
  userId: string
  organisationId: string
  reload: () => void
  readOnly: boolean
  modelError: { isError: boolean; error: unknown }
}) {
  const { data: me } = useCurrentUser()
  const commentsQuery = useDocumentComments(documentId)
  const [zoom, setZoom] = useState(100)
  const [showRuler, setShowRuler] = useState(false)
  const [openDraftId, setOpenDraftId] = useState<string>()
  const narrowViewport = useMediaQuery('(max-width: 767px)')
  const [activeCommentId, setActiveCommentId] = useState<string>()
  const [composing, setComposing] = useState(false)
  const drafts = useScriboDrafts({ documentId, userId, organisationId }, latest)
  const { base, active, recovery } = drafts
  const { model, versionId, versionNumber } = base
  const pendingDrafts = active?.state.drafts ?? {}
  const [committed, setCommitted] = useState<number>()
  const canEdit = !readOnly
  const edit = useEditDocument(documentId, matterId, (input, saved) => {
    if (active?.operations !== input.operations) return
    setCommitted(saved.versionNumber)
    drafts.committed()
  })
  const waiting = committed !== undefined && latest.versionNumber < committed
  const conflict = edit.error instanceof ApiError && edit.error.status === 409
  const newer = latest.versionId !== versionId
  const review = useScriboReview({
    documentId,
    matterId,
    base,
    state: active?.state,
    status:
      edit.isPending || waiting
        ? 'saving'
        : newer || conflict
          ? 'stale'
          : !active
            ? 'saved'
            : edit.isError
              ? 'failed'
              : 'unsaved',
    onSaved: setCommitted,
    reload,
    canEdit,
  })
  const clean = review.changesShown
    ? null
    : cleanView(model, active?.state ?? emptyDraftState())
  const blocked =
    edit.isPending || waiting || newer || conflict || review.pending || !canEdit
  const tooLarge = (active?.operations.length ?? 0) > 10_000
  const canSave = Boolean(active?.operations.length) && !blocked && !tooLarge

  const checksShown = useRightSlotTarget('checks') !== null
  const legalChecks = checksShown
    ? {
        references: checkCrossReferences(
          model,
          [],
          new Set(),
          pendingDrafts,
          {},
        ),
        terms: checkDefinedTerms(model, [], [], new Set(), pendingDrafts, {}),
      }
    : null
  const authorities = checksShown
    ? extractAuthorities(model, pendingDrafts, [], [], {})
    : []
  const comments = useWorkspaceComments({
    documentId,
    query: commentsQuery,
    commentTarget: review.commentTarget,
    currentUserId: me?.user.id,
    canModerate: me?.user.role === 'owner' || me?.user.role === 'admin',
    revealCommentAnchor: review.revealAnchor,
  })
  const rows = scriboReviewRows({
    model,
    changes: model.changes,
    comments: comments.props.comments,
    importedComments: comments.props.importedComments,
    drafts: active?.state.drafts,
  })
  const counts = scriboReviewCounts(rows)
  const editorComments = useMemo(
    () =>
      reviewCommentMarks(
        comments.props.comments,
        comments.props.importedComments,
      ),
    [comments.props.comments, comments.props.importedComments],
  )
  const activeChangeIds = review.changes.activeChangeIds
  const activeRow = rows.find((row) =>
    row.kind === 'change'
      ? itemChangeIds(row.item).some((id) => activeChangeIds.includes(id))
      : row.id === activeCommentId,
  )
  const navigation = reviewNavigation(rows, review.filter, activeRow?.rowId)
  const visibleRows = navigation.visible
  const currentRow = navigation.current
  const canPreviousRow = navigation.canPrevious
  const canNextRow = navigation.canNext

  function selectRow(row: ScriboReviewRow) {
    review.revealInPanel(row.kind)
    setComposing(false)
    if (row.kind === 'change') {
      setActiveCommentId(undefined)
      review.changes.selectItem(row.item)
      return
    }
    review.changes.clearActive()
    setActiveCommentId(row.id)
    if (row.anchor) review.revealAnchor(row.anchor)
  }

  function stepRows(direction: -1 | 1) {
    if (visibleRows.length === 0) return
    const nextIndex =
      navigation.index < 0
        ? direction === 1
          ? 0
          : visibleRows.length - 1
        : navigation.index + direction
    const next = visibleRows[nextIndex]
    if (next) selectRow(next)
  }

  function selectInlineChange(changeId: string) {
    const row = rows.find(
      (candidate) =>
        candidate.kind === 'change' &&
        itemChangeIds(candidate.item).includes(changeId),
    )
    if (!row || row.kind !== 'change') return
    review.revealInPanel('change')
    setComposing(false)
    setActiveCommentId(undefined)
    review.changes.selectItem(row.item)
  }

  function moveInlineChange(fromId: string, direction: -1 | 1) {
    const changeRows = rows.filter(
      (row): row is Extract<ScriboReviewRow, { kind: 'change' }> =>
        row.kind === 'change',
    )
    const index = changeRows.findIndex((row) =>
      itemChangeIds(row.item).includes(fromId),
    )
    if (index < 0) return
    const next = changeRows[index + direction]
    if (next) selectInlineChange(itemChangeIds(next.item)[0] ?? '')
  }

  function selectInlineComment(commentId: string) {
    const row = rows.find(
      (candidate) => candidate.kind === 'comment' && candidate.id === commentId,
    )
    if (!row || row.kind !== 'comment') return
    selectRow(row)
  }

  const commentReason = scriboCommentReason({
    canEdit,
    changesShown: review.changesShown,
    edited: Boolean(review.selection?.edited),
    hasTarget: Boolean(review.commentTarget),
  })
  const bulkReason = review.changes.bulkUnavailable
  const addComment = () => {
    if (commentReason) return
    review.revealInPanel('comment')
    setComposing(true)
  }
  const decideActive = (action: 'accept' | 'reject') => {
    if (!canEdit || !activeRow || activeRow.kind !== 'change') return
    review.changes.decideItem(action, activeRow.item)
  }

  const reviewTools = scriboReviewTools({
    changesShown: review.changesShown,
    onToggleChanges: review.toggleChanges,
    commentReason,
    onAddComment: addComment,
    canPrevious: canPreviousRow,
    canNext: canNextRow,
    onStep: stepRows,
    bulkReason,
    pending: review.pending,
    onDecideAll: (action) => {
      if (bulkReason(action)) return
      review.openPanel()
      review.changes.requestBulkDecision(action)
    },
  })

  usePublishDocumentDirty(Boolean(active || recovery?.items.length))
  const save = () => {
    if (!active || !canSave) return
    edit.mutate({ baseVersionId: versionId, operations: active.operations })
  }
  const saveState = scriboEditorSaveState({
    saving: edit.isPending || waiting,
    newer: newer || conflict,
    active: Boolean(active),
    failed: edit.isError,
    versionNumber,
  })
  const editorProps = {
    title: filename,
    showTitle: false,
    zoom,
    onZoomChange: setZoom,
    showRuler,
    onToggleRuler: () => setShowRuler((value) => !value),
    onSave: save,
    canSave,
    saving: edit.isPending,
    ...saveState,
    unsaved: Boolean(active),
    reviewTools,
    defaultTab: 'review' as const,
    initialView: narrowViewport ? ('web' as const) : ('print' as const),
    externalComments: editorComments,
    activeCommentId,
    activeChangeIds,
    onSelectChange: selectInlineChange,
    onMoveChange: moveInlineChange,
    onSelectComment: selectInlineComment,
    reviewCounts: { changes: counts.changes, comments: counts.comments },
    onOpenReview: review.openPanel,
  }

  return (
    <>
      <DocxRightSlotTabs
        checks={checksLoad(modelError, legalChecks)}
        checksFocus={null}
        authorities={authorities}
        onSelect={() => undefined}
      />
      <RightSlotHiddenTab tab="comments" />
      <div className="flex min-h-0 flex-1 flex-col">
        <ScriboWorkspaceNotices
          tooLarge={tooLarge}
          memoryOnly={drafts.memoryOnly}
          isPending={edit.isPending}
          error={edit.error}
          editingLost={!canEdit && Boolean(active)}
          newer={newer}
          conflict={conflict}
          waiting={waiting}
          drafts={drafts}
          openDraftId={openDraftId}
          onOpenDraftChange={(open, draftId) =>
            setOpenDraftId(open ? draftId : undefined)
          }
          onOpenNewer={() => {
            drafts.reviewLatest()
            edit.reset()
          }}
          onReload={reload}
          documentId={documentId}
          disabled={blocked}
          decisionError={review.panelOpen ? null : review.changes.error}
          notices={review.panelOpen ? [] : review.notices}
        />
        <ScriboHiddenChangesWarning
          show={!review.changesShown && Boolean(clean?.incomplete)}
        />
        {recovery ? (
          <div
            className="scribo-review-layout"
            onKeyDown={(event) => {
              if (event.defaultPrevented) return
              documentWorkspaceKeyDown(event, {
                save,
                review: {
                  onAccept: () => decideActive('accept'),
                  onReject: () => decideActive('reject'),
                  onNext: () => stepRows(1),
                  onPrevious: () => stepRows(-1),
                },
              })
            }}
          >
            <div className="scribo-review-document">
              <div
                className={clean ? 'h-full print:hidden' : 'h-full'}
                style={clean ? { visibility: 'hidden' } : undefined}
                inert={clean !== null}
              >
                <ScriboEditor
                  key={drafts.generation}
                  {...(active
                    ? {
                        initialDraft: {
                          editor: active.state,
                          format: active.state.format,
                        },
                      }
                    : {})}
                  {...editorProps}
                  readOnly={blocked || clean !== null}
                  model={model}
                  onApplyOperations={drafts.change}
                  onSelectionChange={review.onSelectionChange}
                />
              </div>
              {clean ? (
                <div className="absolute inset-0">
                  <ScriboEditor
                    key={`${versionId}:${String(drafts.generation)}`}
                    initialDraft={{
                      editor: clean.state,
                      format: clean.state.format,
                    }}
                    {...editorProps}
                    readOnly
                    model={clean.model}
                  />
                </div>
              ) : null}
              <ActiveChangeOutline
                activeChangeIds={review.changesShown ? activeChangeIds : []}
              />
            </div>
            {review.panelOpen ? (
              <ScriboReviewPanel
                review={review.changes}
                rows={rows}
                counts={counts}
                filter={review.filter}
                onFilterChange={review.setFilter}
                activeRowId={activeRow?.rowId}
                currentRowId={currentRow?.rowId}
                visible={visibleRows}
                canPrevious={canPreviousRow}
                canNext={canNextRow}
                onSelectRow={selectRow}
                onStep={stepRows}
                canEdit={canEdit}
                comments={comments.props}
                commentsLoadError={
                  comments.load.status === 'error'
                    ? comments.load.error instanceof ApiError
                      ? comments.load.error.message
                      : 'Comments could not be loaded. Reload the document to try again.'
                    : null
                }
                commentQuote={review.selection?.text ?? ''}
                composing={composing}
                onCancelComposing={() => setComposing(false)}
                onClose={() => {
                  review.closePanel()
                  setComposing(false)
                }}
                notices={review.notices}
                undoDecision={review.undoDecision}
                undoFailed={Boolean(review.undoFailed)}
                onUndoDecision={() => review.undoDecision?.()}
              />
            ) : null}
          </div>
        ) : (
          <LoadingBlock label="Checking for unsaved changes" />
        )}
      </div>
      <BulkDecisionDialog
        review={review.changes}
        versionNumber={versionNumber}
      />
    </>
  )
}
