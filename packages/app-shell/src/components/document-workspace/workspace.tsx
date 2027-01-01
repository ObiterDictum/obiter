import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Button, EmptyState } from '@obiter/ui'
import { usePreferredEditor } from '../../preferred-editor'
import { downloadPlainText } from '../../document-edits'
import { clampFindIndex, pdfFindHits } from '../../document-find'
import { useFindState } from './use-workspace-find'
import { workspaceKind } from '../../document-kind'
import { documentWorkspaceKeyDown } from '../../document-workspace-keys'
import { useDocumentPdfView } from '../../document-workspace-api'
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
import { PdfWorkspaceToolbar } from './pdf-toolbar'
import {
  TxtWorkspace,
  UnsupportedWorkspace,
  useDownloadOriginal,
} from './download-workspaces'
import { RedactedMark } from '../../redacted-mark'
import { RedactedCopyNotice } from './redacted-copy-notice'
import { ReadOnlyDocxView } from './read-only-docx-view'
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
  canMakeEditableCopy?: boolean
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
  canMakeEditableCopy = false,
}: DocumentWorkspaceProps) {
  const preferredEditor = usePreferredEditor()
  const kind = workspaceKind(version?.fileType)
  const ready = version?.documentStatus === 'ready'
  const copy = document?.redactedCopy ?? null
  const copyReadOnly = copy?.readOnly === true
  const notice =
    copy && version ? (
      <RedactedCopyNotice
        documentId={documentId}
        fileType={version.fileType}
        copy={copy}
        canMakeEditableCopy={canMakeEditableCopy}
      />
    ) : null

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
      <VerifiedViewer highlight={highlight} notice={notice}>
        <TxtWorkspace
          documentId={documentId}
          filename={highlight.documentName}
          layout={layout}
          mark={
            <RedactedMark
              redaction={version.redaction}
              kind={copy?.kind}
              producedAt={version.createdAt}
            />
          }
        />
      </VerifiedViewer>
    )
  }
  if (kind === 'pdf') {
    return (
      <VerifiedViewer highlight={highlight} notice={notice}>
        <PdfWorkspace
          documentId={documentId}
          filename={highlight.documentName}
          layout={layout}
          readOnlyCopy={copyReadOnly}
          mark={
            <RedactedMark
              redaction={version.redaction}
              kind={copy?.kind}
              producedAt={version.createdAt}
            />
          }
        />
      </VerifiedViewer>
    )
  }
  if (!copyReadOnly && preferredEditor === 'word') {
    return (
      <VerifiedViewer dock={false} notice={notice}>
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
  if (copyReadOnly) {
    return (
      <VerifiedViewer dock={false} notice={notice}>
        <ReadOnlyDocxView
          documentId={documentId}
          versionId={version.id}
          filename={highlight.documentName}
          layout={layout}
        />
      </VerifiedViewer>
    )
  }
  if (preferredEditor === 'scribo') {
    return (
      <VerifiedViewer dock={false} notice={notice}>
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
    <VerifiedViewer dock={false} highlight={highlight} notice={notice}>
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
  notice,
}: {
  children: ReactNode
  dock?: boolean
  notice?: ReactNode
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
      {notice}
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

function PdfWorkspace({
  documentId,
  filename,
  layout,
  readOnlyCopy = false,
  mark,
}: {
  documentId: string
  filename: string
  layout: DocumentWorkspaceLayout
  readOnlyCopy?: boolean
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
  const pagesHidden = view.isError && readOnlyCopy

  return (
    <WorkspaceShell layout={layout} onKeyDown={documentWorkspaceKeyDown}>
      <WorkspaceRibbon>
        <PdfWorkspaceToolbar
          mark={mark}
          find={
            pagesHidden
              ? undefined
              : find.toolbar(findHits, activeFindIndex, (hit) =>
                  setPageIndex(hit.pageIndex),
                )
          }
          zoom={pagesHidden ? undefined : zoom}
          onZoom={pagesHidden ? undefined : setZoom}
          onExportText={
            pagesHidden
              ? undefined
              : () => {
                  if (view.data) downloadPlainText(filename, view.data.text)
                }
          }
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
        readOnlyCopy ? (
          <div className="p-6">
            <EmptyState
              title="The pages of this copy cannot be shown here"
              body="Download it and check every page before you send it out."
              action={
                <Button variant="secondary" onClick={download}>
                  Download the PDF
                </Button>
              }
            />
          </div>
        ) : (
          <QueryError
            error={view.error}
            fallback="The PDF layout could not be loaded."
          />
        )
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
