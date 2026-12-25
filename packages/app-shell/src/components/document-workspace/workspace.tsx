import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { EmptyState } from '@obiter/ui'
import { FileArrowDown } from '@obiter/ui/icons'
import { usePreferredEditor } from '../../preferred-editor'
import { downloadBlob, downloadPlainText } from '../../document-edits'
import { clampFindIndex, pdfFindHits } from '../../document-find'
import { useFindState } from './use-workspace-find'
import { workspaceKind } from '../../document-kind'
import { documentWorkspaceKeyDown } from '../../document-workspace-keys'
import {
  fetchDocumentDownload,
  useDocumentPdfView,
  useDocumentText,
} from '../../document-workspace-api'
import {
  documentFilename,
  type DocumentVersionRecord,
  type MatterDocumentRecord,
} from '../../documents'
import {
  DocumentDraftStatusProvider,
  useDocumentDraftStatus,
} from './document-draft-status'
import {
  VerificationWorkspaceProvider,
  useVerificationWorkspace,
  type VerifyPanelRequest,
} from '../verification/verification-context'
import { verificationFailureLabel } from '../../verification-copy'
import { VerificationDock } from '../verification/verification-dock'
import { DocxWorkspace } from './docx-workspace'
import { DocumentDesk } from './document-page'
import { DocumentPdfPages } from './pdf-view'
import { EditorIconButton } from './editor-controls'
import { PdfWorkspaceToolbar } from './pdf-toolbar'
import { RedactedMark } from '../../redacted-mark'
import { HighlightBubble } from '../../views/highlight-bubble'
import {
  LoadingBlock,
  QueryError,
  WorkspaceRibbon,
  WorkspaceShell,
} from './workspace-chrome'
import type { DocumentWorkspaceLayout } from './workspace-chrome'

const EmbeddedWordWorkspace = lazy(() => import('./embedded-word-workspace'))
const ScriboDocxWorkspace = lazy(() =>
  import('./scribo-docx-workspace').then((module) => ({
    default: module.ScriboDocxWorkspace,
  })),
)

export type { VerifyPanelRequest }

type DocumentWorkspaceProps = {
  documentId: string
  version: DocumentVersionRecord | null | undefined
  layout?: DocumentWorkspaceLayout
  document?: MatterDocumentRecord
  versions?: DocumentVersionRecord[]
  headerLinks?: { matter?: ReactNode }
  onViewVersion?: (versionId: string) => void
  onDocumentEdited?: () => void
  verifyRequest?: VerifyPanelRequest | null
  readOnly?: boolean
}

export function DocumentWorkspace(props: DocumentWorkspaceProps) {
  const kind = workspaceKind(props.version?.fileType)
  const draftStatus = useDocumentDraftStatus()
  if (draftStatus)
    return (
      <VerificationWorkspaceProvider
        key={kind === 'pdf' ? props.version?.id : undefined}
        documentId={props.documentId}
        mappable={kind === 'docx'}
        verifyRequest={props.verifyRequest}
      >
        <DocumentWorkspaceBody key={props.documentId} {...props} />
      </VerificationWorkspaceProvider>
    )
  return (
    <DocumentDraftStatusProvider
      key={props.documentId}
      onDirtyChange={props.onDocumentEdited}
    >
      <VerificationWorkspaceProvider
        key={kind === 'pdf' ? props.version?.id : undefined}
        documentId={props.documentId}
        mappable={kind === 'docx'}
        verifyRequest={props.verifyRequest}
      >
        <DocumentWorkspaceBody key={props.documentId} {...props} />
      </VerificationWorkspaceProvider>
    </DocumentDraftStatusProvider>
  )
}

function DocumentWorkspaceBody({
  documentId,
  version,
  layout = 'page',
  document,
  versions = [],
  headerLinks,
  onViewVersion,
  onDocumentEdited,
  verifyRequest,
  readOnly = false,
}: DocumentWorkspaceProps) {
  const preferredEditor = usePreferredEditor()
  const kind = workspaceKind(version?.fileType)
  const ready = version?.documentStatus === 'ready'

  if (!version) return null
  if (version.documentStatus === 'failed') {
    return (
      <div className="flex h-full flex-col">
        <VerificationDock />
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState
            title="This document could not be opened"
            body={
              version.failureReason ??
              (kind === 'pdf'
                ? verificationFailureLabel('pdf_text_unavailable')
                : 'The document text could not be read. Try uploading it again.')
            }
          />
        </div>
      </div>
    )
  }
  if (!ready) {
    return (
      <div className="flex h-full flex-col">
        <VerificationDock />
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState
            title="Document is not ready to open"
            body={`Status is ${version.documentStatus}. The workspace opens when extraction finishes.`}
          />
        </div>
      </div>
    )
  }
  if (kind === 'other') {
    return (
      <VerifiedViewer>
        <UnsupportedWorkspace
          documentId={documentId}
          filename={documentFilename(document, version)}
          layout={layout}
        />
      </VerifiedViewer>
    )
  }
  const highlight = {
    matterId: version.matterId,
    documentId,
    documentName: documentFilename(document, version),
    versionId: version.id,
  }
  if (kind === 'txt') {
    return (
      <VerifiedViewer highlight={highlight}>
        <TxtWorkspace
          documentId={documentId}
          filename={highlight.documentName}
          layout={layout}
          mark={
            <RedactedMark
              redaction={version.redaction}
              producedAt={version.createdAt}
            />
          }
        />
      </VerifiedViewer>
    )
  }
  if (kind === 'pdf') {
    return (
      <VerifiedViewer highlight={highlight}>
        <PdfWorkspace
          documentId={documentId}
          filename={highlight.documentName}
          layout={layout}
          mark={
            <RedactedMark
              redaction={version.redaction}
              producedAt={version.createdAt}
            />
          }
        />
      </VerifiedViewer>
    )
  }
  if (preferredEditor === 'word') {
    return (
      <VerifiedViewer dock={false}>
        <Suspense fallback={<LoadingBlock label="Loading Word editor" />}>
          <EmbeddedWordWorkspace
            documentId={documentId}
            versionId={version.id}
            versionNumber={version.versionNumber}
            matterId={version.matterId}
            filename={highlight.documentName}
            layout={layout}
            onDocumentEdited={onDocumentEdited}
          />
        </Suspense>
      </VerifiedViewer>
    )
  }
  if (preferredEditor === 'scribo') {
    return (
      <VerifiedViewer dock={false}>
        <Suspense fallback={<LoadingBlock label="Loading Scribo editor" />}>
          <ScriboDocxWorkspace
            documentId={documentId}
            matterId={version.matterId}
            filename={highlight.documentName}
            layout={layout}
            readOnly={readOnly}
          />
        </Suspense>
      </VerifiedViewer>
    )
  }
  return (
    <VerifiedViewer dock={false} highlight={highlight}>
      <DocxWorkspace
        documentId={documentId}
        verifyRequest={verifyRequest}
        versionId={version.id}
        versionNumber={version.versionNumber}
        matterId={version.matterId}
        filename={highlight.documentName}
        layout={layout}
        document={document}
        versions={versions}
        headerLinks={headerLinks}
        onViewVersion={onViewVersion}
      />
    </VerifiedViewer>
  )
}

function VerifiedViewer({
  children,
  dock = true,
  highlight,
}: {
  children: ReactNode
  dock?: boolean
  highlight?: {
    matterId: string
    documentId: string
    documentName: string
    versionId?: string
  }
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  return (
    <div className="flex h-full min-h-0 flex-col">
      {dock ? <VerificationDock /> : null}
      <div ref={containerRef} className="flex min-h-0 flex-1 flex-col">
        {children}
      </div>
      {highlight ? (
        <HighlightBubble
          containerRef={containerRef}
          matterId={highlight.matterId}
          documentId={highlight.documentId}
          documentName={highlight.documentName}
          versionId={highlight.versionId}
        />
      ) : null}
    </div>
  )
}

async function downloadOriginal(documentId: string, filename: string) {
  downloadBlob(filename, await fetchDocumentDownload(documentId))
}

function useDownloadOriginal(documentId: string, filename: string) {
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

function TxtWorkspace({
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

function UnsupportedWorkspace({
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

function PdfWorkspace({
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
  const view = useDocumentPdfView(documentId)
  const [zoom, setZoom] = useState(100)
  const verification = useVerificationWorkspace()
  const pageIndex = verification?.pdfPageIndex ?? 0
  const setPageIndex = (index: number) => verification?.setPdfPageIndex(index)
  const find = useFindState()
  const { downloadError, download } = useDownloadOriginal(documentId, filename)

  useEffect(() => {
    const route = (event: KeyboardEvent) => {
      if (event.target === document.body) documentWorkspaceKeyDown(event)
    }
    document.addEventListener('keydown', route)
    return () => document.removeEventListener('keydown', route)
  }, [])

  const findHits = useMemo(
    () => (view.data ? pdfFindHits(view.data, find.query, find.options) : []),
    [view.data, find.query, find.options],
  )
  const activeFindIndex = clampFindIndex(find.index, findHits.length)

  return (
    <WorkspaceShell layout={layout} onKeyDown={documentWorkspaceKeyDown}>
      <WorkspaceRibbon>
        <PdfWorkspaceToolbar
          mark={mark}
          find={find.toolbar(findHits, activeFindIndex, (hit) =>
            setPageIndex(hit.pageIndex),
          )}
          zoom={zoom}
          onZoom={setZoom}
          onExportText={() => {
            if (view.data) downloadPlainText(filename, view.data.text)
          }}
          onDownload={download}
        />
        {downloadError ? (
          <p className="px-3 pb-2 text-sm text-danger" role="status">
            {downloadError}
          </p>
        ) : null}
      </WorkspaceRibbon>
      {view.isLoading ? (
        <LoadingBlock label="Loading PDF layout" />
      ) : view.isError ? (
        <QueryError
          error={view.error}
          fallback="The PDF layout could not be loaded."
        />
      ) : view.data ? (
        <DocumentDesk>
          <DocumentPdfPages
            view={view.data}
            pageIndex={pageIndex}
            onPageIndexChange={setPageIndex}
            zoom={zoom}
            find={{ hits: findHits, active: activeFindIndex }}
          />
        </DocumentDesk>
      ) : null}
    </WorkspaceShell>
  )
}
