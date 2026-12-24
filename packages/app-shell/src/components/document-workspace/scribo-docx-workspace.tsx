import '@scribo/react/editor.css'
import { useState } from 'react'
import type {
  DocumentEditOperation,
  DocumentModelWire,
} from '@obiter/contracts'
import { ScriboEditor, type EditorDraft } from '@scribo/react'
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
      ) : loaded ? (
        <ScriboSession
          key={loaded.versionId}
          documentId={documentId}
          matterId={matterId}
          filename={filename}
          model={loaded.model}
          versionId={loaded.versionId}
          versionNumber={loaded.versionNumber}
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
  model,
  versionId,
  versionNumber,
  modelError,
}: {
  documentId: string
  matterId: string
  filename: string
  model: DocumentModelWire
  versionId: string
  versionNumber: number
  modelError: { isError: boolean; error: unknown }
}) {
  const { data: me } = useCurrentUser()
  const edit = useEditDocument(documentId, matterId)
  const commentsQuery = useDocumentComments(documentId)
  const [zoom, setZoom] = useState(100)
  const [showRuler, setShowRuler] = useState(true)
  const [operations, setOperations] = useState<DocumentEditOperation[]>([])
  const [pendingDrafts, setPendingDrafts] = useState<Record<string, string>>({})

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

  usePublishDocumentDirty(operations.length > 0)

  const applyOperations = (
    next: DocumentEditOperation[],
    draft: EditorDraft,
  ) => {
    setOperations(next)
    setPendingDrafts(draft.editor.drafts)
  }

  const save = () => {
    if (operations.length === 0 || edit.isPending) return
    edit.mutate({ baseVersionId: versionId, operations })
  }

  const statusBarText = edit.isError
    ? 'Save failed. Your changes are still here; try again.'
    : edit.isPending
      ? 'Saving…'
      : operations.length > 0
        ? 'Unsaved changes'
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
        <ScriboEditor
          model={model}
          title={filename}
          showTitle={false}
          zoom={zoom}
          onZoomChange={setZoom}
          showRuler={showRuler}
          onToggleRuler={() => setShowRuler((value) => !value)}
          onApplyOperations={applyOperations}
          onSave={save}
          canSave={operations.length > 0 && !edit.isPending}
          saving={edit.isPending}
          versionLabel={`v${String(versionNumber)}`}
          statusBarText={statusBarText}
        />
      </div>
    </>
  )
}
