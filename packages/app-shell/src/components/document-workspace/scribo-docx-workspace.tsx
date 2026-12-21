import '@scribo/react/editor.css'
import { useRef, useState } from 'react'
import {
  normaliseEditText,
  type DocumentEditOperation,
  type DocumentModelWire,
} from '@obiter/contracts'
import { applyWordEdit, emptyEditorState, type EditorState } from '@scribo/core'
import { ScriboEditor, type ParagraphWordEdit } from '@scribo/react'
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
import {
  applyRunDrafts,
  buildBaselineTexts,
  DRAFT_HISTORY_LIMIT,
  pendingFromShadow,
  replaceRunOperations,
  sameDrafts,
  type Drafts,
} from './scribo-workspace-drafts'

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
  const [editorModel, setEditorModel] = useState(model)
  const [editorKey, setEditorKey] = useState(0)
  const [pendingDrafts, setPendingDrafts] = useState<Drafts>({})
  const [formatOperations, setFormatOperations] = useState<
    DocumentEditOperation[]
  >([])
  const [history, setHistory] = useState<{
    past: Drafts[]
    future: Drafts[]
  }>({ past: [], future: [] })
  const [baseline] = useState(() => buildBaselineTexts(model))
  const shadow = useRef<EditorState>(emptyEditorState())
  const draftSequence = useRef(0)
  const pending = useRef<Drafts>({})
  const past = useRef<Drafts[]>([])
  const future = useRef<Drafts[]>([])
  const lastPushAt = useRef(0)
  const editorModelRef = useRef(model)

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

  const operations = [
    ...replaceRunOperations(model, pendingDrafts),
    ...formatOperations,
  ]
  usePublishDocumentDirty(operations.length > 0)

  const recordPending = (next: Drafts) => {
    const previous = pending.current
    if (sameDrafts(previous, next)) return
    const now = Date.now()
    if (now - lastPushAt.current > 800) {
      const nextPast = [...past.current, previous].slice(-DRAFT_HISTORY_LIMIT)
      past.current = nextPast
      future.current = []
      setHistory({ past: nextPast, future: [] })
    }
    lastPushAt.current = now
    pending.current = next
    setPendingDrafts(next)
  }

  const recordShadow = (state: EditorState) => {
    shadow.current = state
    recordPending(pendingFromShadow(editorModelRef.current, state, baseline))
  }

  const onWordEdit = (wordEdit: ParagraphWordEdit) => {
    draftSequence.current += 1
    const result = applyWordEdit(
      editorModelRef.current,
      shadow.current,
      wordEdit,
      `scribo-draft-${String(draftSequence.current)}`,
    )
    if (result) recordShadow(result.state)
  }

  const onRunTextChange = (runId: string, text: string) => {
    recordShadow({
      ...shadow.current,
      drafts: { ...shadow.current.drafts, [runId]: normaliseEditText(text) },
    })
  }

  const stepHistory = (direction: 'undo' | 'redo') => {
    const current = { ...pending.current }
    let target: Drafts | undefined
    if (direction === 'undo') {
      target = past.current[past.current.length - 1]
      if (!target) return
      const nextPast = past.current.slice(0, -1)
      const nextFuture = [...future.current, current].slice(
        -DRAFT_HISTORY_LIMIT,
      )
      past.current = nextPast
      future.current = nextFuture
      setHistory({ past: nextPast, future: nextFuture })
    } else {
      target = future.current[future.current.length - 1]
      if (!target) return
      const nextFuture = future.current.slice(0, -1)
      const nextPast = [...past.current, current].slice(-DRAFT_HISTORY_LIMIT)
      past.current = nextPast
      future.current = nextFuture
      setHistory({ past: nextPast, future: nextFuture })
    }
    const restored = { ...target }
    pending.current = restored
    setPendingDrafts(restored)
    setFormatOperations([])
    const nextModel = applyRunDrafts(model, restored)
    editorModelRef.current = nextModel
    shadow.current = emptyEditorState()
    setEditorModel(nextModel)
    setEditorKey((value) => value + 1)
    lastPushAt.current = 0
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
          key={editorKey}
          model={editorModel}
          title={filename}
          showTitle={false}
          zoom={zoom}
          onZoomChange={setZoom}
          showRuler={showRuler}
          onToggleRuler={() => setShowRuler((value) => !value)}
          onWordEdit={onWordEdit}
          onRunTextChange={onRunTextChange}
          onApplyOperations={setFormatOperations}
          onSave={save}
          canSave={operations.length > 0 && !edit.isPending}
          saving={edit.isPending}
          onUndo={() => stepHistory('undo')}
          canUndo={history.past.length > 0}
          onRedo={() => stepHistory('redo')}
          canRedo={history.future.length > 0}
          versionLabel={`v${String(versionNumber)}`}
          statusBarText={statusBarText}
        />
      </div>
    </>
  )
}
