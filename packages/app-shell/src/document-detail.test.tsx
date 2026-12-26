import '@obiter/test-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '@obiter/ui'
import { afterEach, describe, expect, it, beforeEach, mock } from 'bun:test'
import { vi } from '../../../scripts/test/vitest-compat'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  Outlet,
} from '@tanstack/react-router'

import type { DocumentDetailResponse } from './documents'
import { ApiError } from './api'

const docs = vi.hoisted(() => ({
  useDocument: vi.fn(),
  useCitationTargets: vi.fn(),
}))
const matters = vi.hoisted(() => ({ useMatter: vi.fn() }))

const documentsModule = { ...(await import('./documents')) }
mock.module('./documents', () => ({
  ...documentsModule,
  useDocument: docs.useDocument,
  useCitationTargets: docs.useCitationTargets,
}))

const componentsDocumentWorkspaceWorkspaceModuleKeys = Object.fromEntries(
  Object.keys(await import('./components/document-workspace/workspace')).map(
    (key) => [key, undefined],
  ),
)
mock.module('./components/document-workspace/workspace', () =>
  Object.assign(
    { ...componentsDocumentWorkspaceWorkspaceModuleKeys },
    (() => ({
      DocumentWorkspace: (props: {
        version?: { filename?: string } | null
        document?: { id?: string }
        readOnly?: boolean
      }) => (
        <div
          data-workspace-stub
          data-document={props.document?.id}
          data-read-only={String(props.readOnly)}
        >
          {props.version?.filename}
        </div>
      ),
    }))(),
  ),
)

const mattersModule = { ...(await import('./matters')) }
mock.module('./matters', () => ({
  ...mattersModule,
  useMatter: matters.useMatter,
}))

const { DocumentDetailLayoutView } = await import('./views/document-detail')

function sampleDocumentDetail(matterId: string): DocumentDetailResponse {
  return {
    document: {
      id: 'doc_1',
      organisationId: 'org_1',
      matterId,
      currentVersionId: 'ver_1',
      logicalKey: 'doc_1',
      createdBy: 'usr_1',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      deletedAt: null,
      deletedBy: null,
      currentVersion: {
        id: 'ver_1',
        organisationId: 'org_1',
        matterId,
        matterDocumentId: 'doc_1',
        filename: 'brief.pdf',
        fileType: 'application/pdf',
        sizeBytes: '1024',
        objectKey:
          'org/org_1/matters/mtr_1/documents/doc_1/versions/ver_1/source',
        textObjectKey: null,
        documentStatus: 'ready',
        failureReason: null,
        versionNumber: 1,
        contentSha256: 'a'.repeat(64),
        syncState: 'synced',
        createdBy: 'usr_1',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    },
    versions: [],
  }
}

function loadingQuery() {
  return { isLoading: true, isError: false, isSuccess: false, data: undefined }
}
function errorQuery() {
  return {
    isLoading: false,
    isError: true,
    isSuccess: false,
    data: undefined,
    error: new ApiError('document_not_found', 'Document not found', 404, 'req'),
    refetch: async () => ({}),
  }
}
function successQuery(data: DocumentDetailResponse) {
  return { isLoading: false, isError: false, isSuccess: true, data }
}

function buildRouter(matterId: string, documentId: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const rootRoute = createRootRoute({
    component: () => (
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <Outlet />
        </ToastProvider>
      </QueryClientProvider>
    ),
  })
  const docRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/matters/$matterId/documents/$documentId',
    component: () => (
      <DocumentDetailLayoutView matterId={matterId} documentId={documentId} />
    ),
  })
  return createRouter({
    routeTree: rootRoute.addChildren([docRoute]),
    history: createMemoryHistory({
      initialEntries: [`/matters/${matterId}/documents/${documentId}`],
    }),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  matters.useMatter.mockReturnValue({
    data: { id: 'mtr_1', name: 'Northgate Foods v Brightwater Packaging' },
  })
  docs.useCitationTargets.mockReturnValue({
    isSuccess: true,
    data: [{ documentId: 'doc_1', canEdit: true }],
  })
})

afterEach(() => {
  cleanup()
})

describe('DocumentDetailLayoutView — matter mismatch', () => {
  it('opens the editor for the document that belongs to the URL matter', async () => {
    docs.useDocument.mockReturnValue(
      successQuery(sampleDocumentDetail('mtr_1')),
    )
    const { container } = render(
      <RouterProvider router={buildRouter('mtr_1', 'doc_1')} />,
    )
    await waitFor(() => {
      expect(container.querySelector('[data-workspace-stub]')).not.toBeNull()
    })
    expect(container.querySelector('[data-workspace-stub]')?.textContent).toBe(
      'brief.pdf',
    )
    expect(screen.queryByText('Document details')).toBeNull()
    expect(screen.getByRole('region', { name: 'Redaction runs' })).toBeTruthy()
  })

  it('renders a mismatch notice instead of the metadata when the document belongs to a different matter', async () => {
    docs.useDocument.mockReturnValue(
      successQuery(sampleDocumentDetail('mtr_real')),
    )
    const { container } = render(
      <RouterProvider router={buildRouter('mtr_wrong', 'doc_1')} />,
    )

    await waitFor(() => {
      expect(
        screen.getByText('This document belongs to a different matter'),
      ).toBeTruthy()
    })
    expect(container.querySelector('h2')?.textContent).not.toBe(
      'Document details',
    )
    expect(screen.queryByText('Document details')).toBeNull()
  })

  it('renders not-found on a document error (not the mismatch path)', async () => {
    docs.useDocument.mockReturnValue(errorQuery())
    render(<RouterProvider router={buildRouter('mtr_1', 'doc_missing')} />)
    await waitFor(() => {
      expect(screen.getByText('This document does not exist')).toBeTruthy()
    })
  })

  it('renders a loading skeleton while pending', async () => {
    docs.useDocument.mockReturnValue(loadingQuery())
    const { container } = render(
      <RouterProvider router={buildRouter('mtr_1', 'doc_1')} />,
    )
    await waitFor(() => {
      expect(container.querySelector('[aria-busy="true"]')).toBeTruthy()
    })
  })
})

describe('DocumentDetailLayoutView — access level', () => {
  it('stays read-only until the document access level is known', async () => {
    docs.useDocument.mockReturnValue(
      successQuery(sampleDocumentDetail('mtr_1')),
    )
    docs.useCitationTargets.mockReturnValue({
      isSuccess: false,
      data: undefined,
    })
    const { container } = render(
      <RouterProvider router={buildRouter('mtr_1', 'doc_1')} />,
    )
    await waitFor(() => {
      expect(container.querySelector('[data-workspace-stub]')).not.toBeNull()
    })
    expect(
      container
        .querySelector('[data-workspace-stub]')
        ?.getAttribute('data-read-only'),
    ).toBe('true')
  })

  it('takes read-only from the real access level', async () => {
    docs.useDocument.mockReturnValue(
      successQuery(sampleDocumentDetail('mtr_1')),
    )
    docs.useCitationTargets.mockReturnValue({
      isSuccess: true,
      data: [{ documentId: 'doc_1', canEdit: false }],
    })
    const { container } = render(
      <RouterProvider router={buildRouter('mtr_1', 'doc_1')} />,
    )
    await waitFor(() => {
      expect(container.querySelector('[data-workspace-stub]')).not.toBeNull()
    })
    expect(
      container
        .querySelector('[data-workspace-stub]')
        ?.getAttribute('data-read-only'),
    ).toBe('true')
  })

  it('is editable only when the target grants edit access', async () => {
    docs.useDocument.mockReturnValue(
      successQuery(sampleDocumentDetail('mtr_1')),
    )
    const { container } = render(
      <RouterProvider router={buildRouter('mtr_1', 'doc_1')} />,
    )
    await waitFor(() => {
      expect(container.querySelector('[data-workspace-stub]')).not.toBeNull()
    })
    expect(
      container
        .querySelector('[data-workspace-stub]')
        ?.getAttribute('data-read-only'),
    ).toBe('false')
  })
})
