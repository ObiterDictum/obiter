import '@scribo/react/editor.css'
import { useRef, useState } from 'react'
import {
  normaliseEditText,
  type DocumentEditOperation,
  type DocumentModelWire,
} from '@obiter/contracts'
import {
  applyWordEdit,
  collectEditOperations,
  editableStories,
  emptyEditorState,
  type EditorState,
} from '@scribo/core'
import { ScriboEditor, type ParagraphWordEdit } from '@scribo/react'
import { useDocumentModel, useEditDocument } from '../../document-workspace-api'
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
        <DocumentLoadError
          error={modelQuery.error}
          onRetry={() => void modelQuery.refetch()}
        />
      ) : loaded ? (
        <ScriboSession
          key={loaded.versionId}
          documentId={documentId}
          matterId={matterId}
          filename={filename}
          model={loaded.model}
          versionId={loaded.versionId}
          versionNumber={loaded.versionNumber}
        />
      ) : (
        <LoadingBlock label="Loading document model" />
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
}: {
  documentId: string
  matterId: string
  filename: string
  model: DocumentModelWire
  versionId: string
  versionNumber: number
}) {
  const edit = useEditDocument(documentId, matterId)
  const [zoom, setZoom] = useState(100)
  const [showRuler, setShowRuler] = useState(true)
  const [runDrafts, setRunDrafts] = useState<Record<string, string>>({})
  const [formatOperations, setFormatOperations] = useState<
    DocumentEditOperation[]
  >([])
  const shadow = useRef<EditorState>(emptyEditorState())
  const draftSequence = useRef(0)

  const recordShadow = (state: EditorState) => {
    shadow.current = state
    setRunDrafts(changedRuns(model, state))
  }

  const onWordEdit = (wordEdit: ParagraphWordEdit) => {
    draftSequence.current += 1
    const result = applyWordEdit(
      model,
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

  const operations = [
    ...collectEditOperations(model, runDrafts, [], [], {}).filter(
      (operation) => operation.type === 'replace_run_text',
    ),
    ...formatOperations,
  ]

  const save = () => {
    if (operations.length === 0 || edit.isPending) return
    edit.mutate({ baseVersionId: versionId, operations })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ScriboEditor
        model={model}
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
        versionLabel={`v${String(versionNumber)}`}
        statusBarText={
          edit.isError
            ? 'Save failed. Your changes are still here; try again.'
            : operations.length > 0
              ? 'Unsaved changes'
              : 'All changes saved'
        }
      />
    </div>
  )
}

function changedRuns(model: DocumentModelWire, state: EditorState) {
  const changed: Record<string, string> = {}
  for (const story of editableStories(model))
    for (const paragraph of story.paragraphs)
      for (const run of paragraph.runs) {
        const text = state.drafts[run.id]
        if (text !== undefined && text !== run.text) changed[run.id] = text
      }
  return changed
}
