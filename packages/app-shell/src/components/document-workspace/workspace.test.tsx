import { command } from './editor-test-commands'

import '@obiter/test-dom'
import { createElement, type PropsWithChildren } from 'react'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'

import type {
  DocumentVersionRecord,
  MatterDocumentRecord,
} from '../../documents'
import { setPreferredEditor } from '../../preferred-editor'

const workspaceApi = vi.hoisted(() => ({
  fetchDocumentDownload: vi.fn(),
  useDocumentPdfView: vi.fn(),
  useDocumentText: vi.fn(),
}))

const documentWorkspaceApiModule = {
  ...(await import('../../document-workspace-api')),
}
const documentWorkspaceApiModuleKeys = Object.fromEntries(
  Object.keys(await import('../../document-workspace-api')).map((key) => [
    key,
    undefined,
  ]),
)
mock.module('../../document-workspace-api', () =>
  Object.assign(
    { ...documentWorkspaceApiModuleKeys },
    (() => {
      const actual = documentWorkspaceApiModule
      return { ...actual, ...workspaceApi }
    })(),
  ),
)

const docxWorkspaceModuleKeys = Object.fromEntries(
  Object.keys(await import('./docx-workspace')).map((key) => [key, undefined]),
)
mock.module('./docx-workspace', () =>
  Object.assign(
    { ...docxWorkspaceModuleKeys },
    (() => ({
      DocxWorkspace: () => <div>Word workspace</div>,
    }))(),
  ),
)

const scriboWorkspaceModuleKeys = Object.fromEntries(
  Object.keys(await import('./scribo-docx-workspace')).map((key) => [
    key,
    undefined,
  ]),
)
mock.module('./scribo-docx-workspace', () =>
  Object.assign(
    { ...scriboWorkspaceModuleKeys },
    (() => ({
      ScriboDocxWorkspace: ({ readOnly }: { readOnly?: boolean }) => (
        <div data-scribo-stub={String(readOnly)}>Scribo workspace</div>
      ),
    }))(),
  ),
)

const readOnlyViewModuleKeys = Object.fromEntries(
  Object.keys(await import('./read-only-docx-view')).map((key) => [
    key,
    undefined,
  ]),
)
mock.module('./read-only-docx-view', () =>
  Object.assign(
    { ...readOnlyViewModuleKeys },
    (() => ({
      ReadOnlyDocxView: ({
        documentId,
        versionId,
      }: {
        documentId: string
        versionId: string
      }) => (
        <div data-read-only-copy={`${documentId}:${versionId}`}>
          Read-only pages
        </div>
      ),
    }))(),
  ),
)

const verification = vi.hoisted(() => ({
  useDocument: vi.fn(),
  useDocumentVerificationRuns: vi.fn(),
  useCreateVerificationRun: vi.fn(),
  useVerificationFindings: vi.fn(),
  latestVerificationRun: vi.fn(),
}))
const documentsModule = { ...(await import('../../documents')) }
const documentsModuleKeys = Object.fromEntries(
  Object.keys(await import('../../documents')).map((key) => [key, undefined]),
)
mock.module('../../documents', () =>
  Object.assign(
    { ...documentsModuleKeys },
    (() => {
      const actual = documentsModule
      return { ...actual, useDocument: verification.useDocument }
    })(),
  ),
)
const verificationRunsModule = { ...(await import('../../verification-runs')) }
const verificationRunsModuleKeys = Object.fromEntries(
  Object.keys(await import('../../verification-runs')).map((key) => [
    key,
    undefined,
  ]),
)
mock.module('../../verification-runs', () =>
  Object.assign(
    { ...verificationRunsModuleKeys },
    (() => {
      const actual = verificationRunsModule
      return {
        ...actual,
        useDocumentVerificationRuns: verification.useDocumentVerificationRuns,
        useCreateVerificationRun: verification.useCreateVerificationRun,
        useVerificationFindings: verification.useVerificationFindings,
        latestVerificationRun: verification.latestVerificationRun,
      }
    })(),
  ),
)

const { DocumentWorkspace } = await import('./workspace')

function wrapper({ children }: PropsWithChildren) {
  return createElement(
    QueryClientProvider,
    {
      client: new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
    },
    children,
  )
}

function renderWorkspace(element: React.ReactElement) {
  return render(element, { wrapper })
}

function version(
  overrides: Partial<DocumentVersionRecord> = {},
): DocumentVersionRecord {
  return {
    id: 'ver_1',
    organisationId: 'org_1',
    matterId: 'mtr_1',
    matterDocumentId: 'doc_1',
    filename: 'brief.docx',
    fileType: 'docx',
    sizeBytes: '1024',
    objectKey: 'org/org_1/matters/mtr_1/documents/doc_1/versions/ver_1/source',
    textObjectKey: null,
    documentStatus: 'ready',
    failureReason: null,
    versionNumber: 1,
    contentSha256: 'a'.repeat(64),
    syncState: 'synced',
    createdBy: 'usr_1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function documentRecord(
  overrides: Partial<MatterDocumentRecord> = {},
): MatterDocumentRecord {
  return {
    id: 'doc_1',
    organisationId: 'org_1',
    matterId: 'mtr_1',
    currentVersionId: 'ver_1',
    logicalKey: 'doc_1',
    createdBy: 'usr_1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    deletedBy: null,
    ...overrides,
  }
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

beforeEach(() => {
  window.localStorage.clear()
  setPreferredEditor('obiter')
  verification.useDocument.mockReturnValue({
    isPending: false,
    isError: false,
    data: {
      document: { currentVersion: { id: 'ver_1', documentStatus: 'ready' } },
    },
  })
  verification.useDocumentVerificationRuns.mockReturnValue({
    isPending: false,
    isError: false,
    data: { runs: [] },
  })
  verification.useCreateVerificationRun.mockReturnValue({
    mutate: vi.fn(),
    isPending: false,
    error: null,
  })
  verification.useVerificationFindings.mockReturnValue({
    isPending: false,
    isError: false,
    findings: [],
  })
  verification.latestVerificationRun.mockReturnValue(null)
})

describe('DocumentWorkspace', () => {
  it('opens the Word workspace for a ready docx version', () => {
    renderWorkspace(
      <DocumentWorkspace documentId="doc_1" version={version()} />,
    )
    expect(screen.getByText('Word workspace')).toBeTruthy()
  })

  it('opens the Scribo workspace for a ready docx version when chosen', async () => {
    setPreferredEditor('scribo')
    renderWorkspace(
      <DocumentWorkspace documentId="doc_1" version={version()} />,
    )
    expect(await screen.findByText('Scribo workspace')).toBeTruthy()
  })

  it('opens a read-only Word copy in the read-only pages, whatever editor is preferred', async () => {
    setPreferredEditor('word')
    renderWorkspace(
      <DocumentWorkspace
        documentId="doc_2"
        version={version()}
        document={documentRecord({
          id: 'doc_2',
          redactedCopy: {
            kind: 'redacted',
            readOnly: true,
            disclosureSafe: false,
          },
        })}
        readOnly
      />,
    )
    const copy = await screen.findByText('Read-only pages')
    expect(copy.getAttribute('data-read-only-copy')).toBe('doc_2:ver_1')
    expect(screen.queryByText('Scribo workspace')).toBeNull()
    expect(screen.queryByText('Word workspace')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Redacted copy' })).toBeTruthy()
    expect(
      screen.queryByRole('button', { name: 'Make an editable copy' }),
    ).toBeNull()
  })

  it('offers an editable copy of a read-only copy only when the server allows it', async () => {
    renderWorkspace(
      <DocumentWorkspace
        documentId="doc_2"
        version={version()}
        document={documentRecord({
          id: 'doc_2',
          redactedCopy: {
            kind: 'redacted',
            readOnly: true,
            disclosureSafe: false,
          },
        })}
        canMakeEditableCopy
      />,
    )
    expect(
      await screen.findByRole('button', { name: 'Make an editable copy' }),
    ).toBeTruthy()
  })

  it('opens the PDF layout view for a ready pdf version', () => {
    workspaceApi.useDocumentPdfView.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        documentId: 'doc_1',
        versionId: 'ver_1',
        versionNumber: 1,
        text: 'Judgment text',
        layout: {
          version: 1,
          pages: [{ width: 200, height: 200 }],
          segments: [
            {
              start: 0,
              end: 13,
              pageIndex: 0,
              x: 10,
              y: 180,
              width: 80,
              height: 12,
            },
          ],
        },
      },
    })
    renderWorkspace(
      <DocumentWorkspace
        documentId="doc_1"
        version={version({ filename: 'bundle.pdf', fileType: 'pdf' })}
      />,
    )
    expect(screen.getByText('View only, not editable')).toBeTruthy()
    expect(screen.getByText('Judgment text')).toBeTruthy()
    expect(command('Download')).toBeTruthy()
  })

  it('hides the page tools when a PDF copy has no pages to show', () => {
    workspaceApi.useDocumentPdfView.mockReturnValue({
      isLoading: false,
      isError: true,
      error: new Error('pdf-view failed'),
      data: undefined,
    })
    renderWorkspace(
      <DocumentWorkspace
        documentId="doc_2"
        version={version({ filename: 'redacted.pdf', fileType: 'pdf' })}
        document={documentRecord({
          id: 'doc_2',
          redactedCopy: {
            kind: 'redacted',
            readOnly: true,
            disclosureSafe: true,
          },
        })}
      />,
    )
    expect(
      screen.getByText('The pages of this copy cannot be shown here'),
    ).toBeTruthy()
    expect(screen.getByText('Download the PDF')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Zoom out' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Zoom in' })).toBeNull()
    expect(screen.queryByLabelText('Find in document')).toBeNull()
  })

  it('shows the PDF evidence page and opens it from the verification dock', async () => {
    workspaceApi.useDocumentPdfView.mockReturnValue({
      data: {
        text: '',
        layout: {
          version: 1,
          pages: [
            { width: 200, height: 200 },
            { width: 200, height: 200 },
          ],
          segments: [],
        },
      },
    })
    verification.latestVerificationRun.mockReturnValue({
      id: 'run_pdf',
      status: 'completed',
      documentVersionId: 'ver_1',
      completedAt: '2026-01-01T00:00:00.000Z',
      summary: { findingCount: 1, flaggedCount: 1 },
    })
    verification.useVerificationFindings.mockReturnValue({
      findings: [
        {
          id: 'pdf_citation',
          type: 'citation_resolution',
          state: 'flagged',
          authorityLabel: 'Example authority',
          explanation: 'Check this citation.',
          excerpt: '[2099] UKSC 9',
          location: { kind: 'text', start: 10, end: 23, page: 2 },
          evidence: [],
        },
      ],
    })
    renderWorkspace(
      <DocumentWorkspace
        documentId="doc_1"
        version={version({ filename: 'bundle.pdf', fileType: 'pdf' })}
      />,
    )
    expect(screen.getByRole('region', { name: 'PDF page 1' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Go to finding' }))
    expect(await screen.findByText('Page 2')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Show in document' }))
    expect(screen.getByRole('region', { name: 'PDF page 2' })).toBeTruthy()
  })

  it('routes the find chord from document-body focus, and only while mounted', () => {
    workspaceApi.useDocumentPdfView.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        documentId: 'doc_1',
        versionId: 'ver_1',
        versionNumber: 1,
        text: 'Judgment text',
        layout: {
          version: 1,
          pages: [{ width: 200, height: 200 }],
          segments: [],
        },
      },
    })
    const { unmount } = renderWorkspace(
      <DocumentWorkspace
        documentId="doc_1"
        version={version({ filename: 'bundle.pdf', fileType: 'pdf' })}
      />,
    )
    const field = screen.getByLabelText('Find in document')

    expect(fireEvent.keyDown(document.body, { key: 'f', ctrlKey: true })).toBe(
      false,
    )
    expect(document.activeElement).toBe(field)

    field.blur()
    const outside = document.body.appendChild(document.createElement('button'))
    expect(fireEvent.keyDown(outside, { key: 'f', ctrlKey: true })).toBe(true)
    expect(document.activeElement).not.toBe(field)

    unmount()
    expect(fireEvent.keyDown(document.body, { key: 'f', ctrlKey: true })).toBe(
      true,
    )
  })

  it('omits the page heading when opened in the matter pane', () => {
    workspaceApi.useDocumentPdfView.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        documentId: 'doc_1',
        versionId: 'ver_1',
        versionNumber: 1,
        text: 'Judgment text',
        layout: {
          version: 1,
          pages: [{ width: 200, height: 200 }],
          segments: [],
        },
      },
    })
    renderWorkspace(
      <DocumentWorkspace
        documentId="doc_1"
        version={version({ filename: 'bundle.pdf', fileType: 'pdf' })}
        layout="pane"
      />,
    )
    expect(screen.queryByRole('heading', { name: 'Document' })).toBeNull()
    expect(screen.getByText('View only, not editable')).toBeTruthy()
  })

  it('renders the extracted text for a ready txt version', () => {
    workspaceApi.useDocumentText.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        documentId: 'doc_1',
        versionId: 'ver_1',
        versionNumber: 1,
        text: 'Plain retrieval text.',
      },
    })
    renderWorkspace(
      <DocumentWorkspace
        documentId="doc_1"
        version={version({ filename: 'notes.txt', fileType: 'txt' })}
      />,
    )
    expect(screen.getByText('Plain retrieval text.')).toBeTruthy()
    expect(screen.getByText('Plain text, not editable')).toBeTruthy()
    expect(command('Download')).toBeTruthy()
  })

  it('surfaces a rejected download as a status message in the text viewer', async () => {
    workspaceApi.useDocumentText.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        documentId: 'doc_1',
        versionId: 'ver_1',
        versionNumber: 1,
        text: 'Plain retrieval text.',
      },
    })
    workspaceApi.fetchDocumentDownload.mockRejectedValue(
      new Error('Download failed.'),
    )
    renderWorkspace(
      <DocumentWorkspace
        documentId="doc_1"
        version={version({ filename: 'notes.txt', fileType: 'txt' })}
      />,
    )
    fireEvent.click(command('Download'))
    const status = await screen.findByText('Download failed.')
    expect(status.closest('[role="status"]')).toBeTruthy()
  })

  it.each([
    {
      documentStatus: 'processing',
      fileType: 'pdf',
      message:
        'This document must finish processing before it can be verified.',
    },
    {
      documentStatus: 'failed',
      fileType: 'application/pdf',
      message:
        'Obiter could not read any text in this PDF, so it could not be verified. Scanned PDFs need a text layer (OCR) first.',
    },
    {
      documentStatus: 'failed',
      fileType: 'txt',
      message:
        'Obiter could not read any text in this document, so it could not be verified.',
    },
  ] as const)(
    'explains Verify availability for a $documentStatus $fileType version',
    ({ documentStatus, fileType, message }) => {
      const currentVersion = version({ documentStatus, fileType })
      verification.useDocument.mockReturnValue({
        isPending: false,
        isError: false,
        data: { document: { currentVersion } },
      })
      renderWorkspace(
        <DocumentWorkspace documentId="doc_1" version={currentVersion} />,
      )
      expect(
        within(screen.getByRole('region', { name: 'Verification' })).getByText(
          message,
        ),
      ).toBeTruthy()
    },
  )

  it('explains when the version is not ready', () => {
    renderWorkspace(
      <DocumentWorkspace
        documentId="doc_1"
        version={version({ documentStatus: 'processing' })}
      />,
    )
    expect(screen.getByText('Document is not ready to open')).toBeTruthy()
  })

  it('shows the stored failure reason in full when extraction failed', () => {
    renderWorkspace(
      <DocumentWorkspace
        documentId="doc_1"
        version={version({
          documentStatus: 'failed',
          failureReason:
            'This PDF appears to be scanned — text extraction requires OCR, which is not yet supported.',
        })}
      />,
    )
    expect(screen.getByText('This document could not be opened')).toBeTruthy()
    expect(
      screen.getByText(
        'This PDF appears to be scanned — text extraction requires OCR, which is not yet supported.',
      ),
    ).toBeTruthy()
  })

  it('falls back to a generic message when a failed version has no reason', () => {
    renderWorkspace(
      <DocumentWorkspace
        documentId="doc_1"
        version={version({ documentStatus: 'failed' })}
      />,
    )
    expect(
      screen.getByText(
        'The document text could not be read. Try uploading it again.',
      ),
    ).toBeTruthy()
  })

  it('offers a download instead of a dead end for an unsupported type', () => {
    renderWorkspace(
      <DocumentWorkspace
        documentId="doc_1"
        version={version({ fileType: 'odt', filename: 'legacy.odt' })}
      />,
    )
    expect(
      screen.getByText('No in-product viewer for this file type'),
    ).toBeTruthy()
    expect(command('Download')).toBeTruthy()
  })
})
