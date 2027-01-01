import { useState, type ReactNode } from 'react'
import { EmptyState } from '@obiter/ui'
import { FileArrowDown } from '@obiter/ui/icons'
import { downloadBlob } from '../../document-edits'
import {
  fetchDocumentDownload,
  useDocumentText,
} from '../../document-workspace-api'
import { DocumentDesk } from './document-page'
import { EditorIconButton } from './editor-controls'
import {
  LoadingBlock,
  QueryError,
  WorkspaceRibbon,
  WorkspaceShell,
  type DocumentWorkspaceLayout,
} from './workspace-chrome'

async function downloadOriginal(documentId: string, filename: string) {
  downloadBlob(filename, await fetchDocumentDownload(documentId))
}

export function useDownloadOriginal(documentId: string, filename: string) {
  const [error, setError] = useState<string | null>(null)

  function download() {
    setError(null)
    void downloadOriginal(documentId, filename).catch((caught: unknown) =>
      setError(caught instanceof Error ? caught.message : 'Download failed.'),
    )
  }

  return { downloadError: error, download }
}

function DownloadRibbon({
  onDownload,
  note,
  error,
  mark,
}: {
  onDownload: () => void
  note: string
  error: string | null
  mark?: ReactNode
}) {
  return (
    <WorkspaceRibbon>
      <div
        className="flex flex-wrap items-center gap-1 px-3 py-2"
        role="toolbar"
        aria-label="Document tools"
      >
        <div className="flex items-center gap-1">
          <EditorIconButton
            label="Download"
            onClick={onDownload}
            icon={<FileArrowDown size={16} aria-hidden />}
          />
        </div>
        {mark}
        <span className="pl-2 text-xs text-muted">{note}</span>
      </div>
      {error ? (
        <p className="px-3 pb-2 text-sm text-danger" role="status">
          {error}
        </p>
      ) : null}
    </WorkspaceRibbon>
  )
}

export function TxtWorkspace({
  documentId,
  filename,
  layout,
  mark,
}: {
  documentId: string
  filename: string
  layout: DocumentWorkspaceLayout
  mark?: ReactNode
}) {
  const textQuery = useDocumentText(documentId)
  const { downloadError, download } = useDownloadOriginal(documentId, filename)

  return (
    <WorkspaceShell layout={layout}>
      <DownloadRibbon
        note="Plain text, not editable"
        error={downloadError}
        onDownload={download}
        mark={mark}
      />
      {textQuery.isLoading ? (
        <LoadingBlock label="Loading document text" />
      ) : textQuery.isError ? (
        <QueryError
          error={textQuery.error}
          fallback="The document text could not be loaded."
        />
      ) : textQuery.data ? (
        <DocumentDesk>
          <pre className="mx-auto w-full max-w-3xl rounded bg-surface p-6 text-sm leading-relaxed whitespace-pre-wrap text-ink">
            {textQuery.data.text}
          </pre>
        </DocumentDesk>
      ) : null}
    </WorkspaceShell>
  )
}

export function UnsupportedWorkspace({
  documentId,
  filename,
  layout,
}: {
  documentId: string
  filename: string
  layout: DocumentWorkspaceLayout
}) {
  const { downloadError, download } = useDownloadOriginal(documentId, filename)

  return (
    <WorkspaceShell layout={layout}>
      <DownloadRibbon
        note="Download to open elsewhere"
        error={downloadError}
        onDownload={download}
      />
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          title="No in-product viewer for this file type"
          body="Word documents open in the model editor, PDFs open as a read-only layout view, and plain text opens as text. Download this file to open it elsewhere."
        />
      </div>
    </WorkspaceShell>
  )
}
