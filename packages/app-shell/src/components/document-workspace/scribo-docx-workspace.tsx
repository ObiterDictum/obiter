import '@scribo/react/editor.css'
import { useState } from 'react'
import type { DocumentModelResponse } from '@obiter/contracts'
import { Button } from '@obiter/ui'
import { ApiError } from '../../api'
import { useScriboDrafts } from './use-scribo-drafts'
import { ScriboDraftReview } from './scribo-draft-review'
import { ScriboEditor } from '@scribo/react'
import { useCurrentUser } from '../../current-user'
import { extractAuthorities } from '../../document-authorities'
import { checkCrossReferences } from '../../document-cross-reference-check'
import { checkDefinedTerms } from '../../document-defined-terms'
import {
  useDocumentComments,
  useDocumentModel,
  useEditDocument,
} from '../../document-workspace-api'
import { useRightSlotTarget } from '../../right-slot-portal'
import { usePublishDocumentDirty } from './document-draft-status'
import {
  checksLoad,
  DocxRightSlotTabs,
  DocumentTabsNotices,
} from './document-right-slot'
import { useWorkspaceComments } from './use-workspace-comments'
import {
  DocumentLoadError,
  LoadingBlock,
  WorkspaceBanner,
  WorkspaceShell,
  type DocumentWorkspaceLayout,
} from './workspace-chrome'

export function ScriboDocxWorkspace({
  documentId,
  matterId,
  filename,
  layout = 'page',
}: {
  documentId: string
  matterId: string
  filename: string
  layout?: DocumentWorkspaceLayout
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
  modelError,
}: {
  documentId: string
  matterId: string
  filename: string
  latest: DocumentModelResponse
  userId: string
  organisationId: string
  reload: () => void
  modelError: { isError: boolean; error: unknown }
}) {
  const { data: me } = useCurrentUser()
  const commentsQuery = useDocumentComments(documentId)
  const [zoom, setZoom] = useState(100)
  const [showRuler, setShowRuler] = useState(true)
  const [openDraftId, setOpenDraftId] = useState<string>()
  const drafts = useScriboDrafts({ documentId, userId, organisationId }, latest)
  const { base, active, recovery } = drafts
  const { model, versionId, versionNumber } = base
  const pendingDrafts = active?.state.drafts ?? {}
  const [committed, setCommitted] = useState<number>()
  const edit = useEditDocument(documentId, matterId, (input, saved) => {
    if (active?.operations !== input.operations) return
    setCommitted(saved.versionNumber)
    drafts.committed()
  })
  const waiting = committed !== undefined && latest.versionNumber < committed
  const conflict = edit.error instanceof ApiError && edit.error.status === 409
  const newer = latest.versionId !== versionId
  const blocked = edit.isPending || waiting || newer || conflict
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
    commentTarget: null,
    currentUserId: me?.user.id,
    canModerate: me?.user.role === 'owner' || me?.user.role === 'admin',
    revealCommentAnchor: () => undefined,
  })

  usePublishDocumentDirty(Boolean(active || recovery?.items.length))
  const save = () => {
    if (!active || !canSave) return
    edit.mutate({ baseVersionId: versionId, operations: active.operations })
  }
  const hasNotice =
    tooLarge ||
    drafts.memoryOnly ||
    (!edit.isPending && (newer || conflict)) ||
    waiting ||
    edit.isError
  const statusBarText = edit.isPending
    ? 'Saving…'
    : waiting
      ? 'Saved. Loading the saved version…'
      : newer || conflict
        ? 'Unsaved changes on an earlier version'
        : active
          ? 'Unsaved changes'
          : recovery?.items.length
            ? 'Unsaved drafts available'
            : 'All changes saved'

  return (
    <>
      <DocxRightSlotTabs
        checks={checksLoad(modelError, legalChecks)}
        checksFocus={null}
        authorities={authorities}
        onSelect={() => undefined}
        comments={comments}
      />
      <div className="flex min-h-0 flex-1 flex-col">
        {hasNotice ? (
          <div className="flex shrink-0 flex-col gap-2 px-3 py-2">
            {tooLarge ? (
              <WorkspaceBanner
                tone="warning"
                role="alert"
                body="This draft exceeds 10,000 edits. Copy your work and undo some changes before saving in smaller groups."
              />
            ) : null}
            {drafts.memoryOnly ? (
              <WorkspaceBanner
                tone="warning"
                role="alert"
                body="This browser cannot store your draft. Keep this tab open until you save."
              />
            ) : null}
            {!edit.isPending && (newer || conflict) ? (
              <WorkspaceBanner
                tone="warning"
                role="alert"
                body="Someone saved a newer version. Your edits are still here. Review them before reapplying."
              >
                {newer ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      drafts.reviewLatest()
                      edit.reset()
                    }}
                  >
                    Open newer version to review
                  </Button>
                ) : (
                  <Button size="sm" onClick={reload}>
                    Load newer version
                  </Button>
                )}
              </WorkspaceBanner>
            ) : waiting ? (
              <WorkspaceBanner tone="info" body="Saved.">
                <Button size="sm" onClick={reload}>
                  Reload saved version
                </Button>
              </WorkspaceBanner>
            ) : edit.isError ? (
              <WorkspaceBanner
                tone="danger"
                role="alert"
                body={saveMessage(edit.error)}
              />
            ) : null}
          </div>
        ) : null}
        {recovery && recovery.items.length > 0 ? (
          <div className="flex shrink-0 flex-col gap-2 px-3 py-2">
            {recovery.items.map((item) => (
              <ScriboDraftReview
                key={item.draftId}
                item={item}
                drafts={drafts}
                documentId={documentId}
                disabled={blocked}
                open={openDraftId === item.draftId}
                onOpenChange={(open) =>
                  setOpenDraftId(open ? item.draftId : undefined)
                }
              />
            ))}
          </div>
        ) : null}
        {recovery ? (
          <ScriboEditor
            key={versionId + ':' + String(drafts.generation)}
            {...(active
              ? {
                  initialDraft: {
                    editor: active.state,
                    format: active.state.format,
                  },
                }
              : {})}
            readOnly={blocked}
            model={model}
            title={filename}
            showTitle={false}
            zoom={zoom}
            onZoomChange={setZoom}
            showRuler={showRuler}
            onToggleRuler={() => setShowRuler((value) => !value)}
            onApplyOperations={drafts.change}
            onSave={save}
            canSave={canSave}
            saving={edit.isPending}
            versionLabel={`v${String(versionNumber)}`}
            statusBarText={statusBarText}
          />
        ) : (
          <LoadingBlock label="Checking for unsaved changes" />
        )}
      </div>
    </>
  )
}

function saveMessage(error: unknown) {
  if (error instanceof ApiError) {
    switch (error.status) {
      case 400:
      case 422:
        return 'The document could not accept these edits. Undo the last change or copy your edits before reopening.'
      case 401:
        return 'Your session expired. Sign in again before saving.'
      case 403:
      case 404:
        return 'You no longer have access to edit this document. Ask the matter owner for access.'
      case 413:
        return 'This save is too large. Copy your edits and save them in smaller groups.'
      case 429:
        return 'Too many save requests. Wait a moment, then save again.'
    }
  }
  return 'The save could not be confirmed. Check your connection and save again. Your edits are still here.'
}
