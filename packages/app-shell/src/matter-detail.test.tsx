import '@obiter/test-dom'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../scripts/test/vitest-compat'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import type { MatterRecord } from './matters'

const mocks = vi.hoisted(() => ({
  useMatter: vi.fn(),
  useMatterDocuments: vi.fn(),
  useUploadMatterDocument: vi.fn(),
  useDeleteMatter: vi.fn(),
  useCurrentUser: vi.fn(),
  useNavigate: vi.fn(),
  useToast: vi.fn(),
  blankDocumentFile: vi.fn(),
}))

const mattersModule = { ...(await import('./matters')) }
mock.module('./matters', () => ({
  ...mattersModule,
  useMatter: mocks.useMatter,
  useDeleteMatter: mocks.useDeleteMatter,
}))

const documentsModule = { ...(await import('./documents')) }
mock.module('./documents', () => ({
  ...documentsModule,
  useMatterDocuments: mocks.useMatterDocuments,
  useUploadMatterDocument: mocks.useUploadMatterDocument,
}))

const currentUserModule = { ...(await import('./current-user')) }
mock.module('./current-user', () => ({
  ...currentUserModule,
  useCurrentUser: mocks.useCurrentUser,
}))

const documentBlankModuleKeys = Object.fromEntries(
  Object.keys(await import('./document-blank')).map((key) => [key, undefined]),
)
mock.module('./document-blank', () =>
  Object.assign(
    { ...documentBlankModuleKeys },
    {
      blankDocumentFile: mocks.blankDocumentFile,
    },
  ),
)

const tanstackReactRouterModule = {
  ...(await import('@tanstack/react-router')),
}
mock.module('@tanstack/react-router', () => ({
  ...tanstackReactRouterModule,
  useNavigate: mocks.useNavigate,
}))

const obiterUiModule = { ...(await import('@obiter/ui')) }
mock.module('@obiter/ui', () => ({
  ...obiterUiModule,
  useToast: mocks.useToast,
}))

const { MatterRouteView } = await import('./views/matter-detail')

const OWNER = {
  user: { id: 'usr_1', email: 'lex@obiter.dev', name: 'Lex', role: 'owner' },
  organisation: { id: 'org_1', name: 'Obiter', plan: 'private_beta' },
}

const at = '2026-01-01T00:00:00.000Z'

function sampleMatter(overrides: Partial<MatterRecord> = {}): MatterRecord {
  return {
    id: 'mtr_1',
    organisationId: 'org_1',
    name: 'Share purchase',
    description: 'Share acquisition of a packaging business.',
    primaryJurisdiction: 'England & Wales',
    secondaryJurisdictions: [],
    legalDomains: ['Corporate'],
    clientReference: 'REF-1',
    status: 'active',
    createdBy: 'usr_1',
    createdAt: at,
    updatedAt: '2026-10-26T09:00:00.000Z',
    deletedAt: null,
    deletedBy: null,
    ...overrides,
  }
}

function noDocuments() {
  return { isLoading: false, isPending: false, isError: false, data: [] }
}

function uploadMutationSpy() {
  const mutate = vi.fn()
  const mutateAsync = vi.fn().mockResolvedValue({
    document: { id: 'doc_1' },
    version: { filename: 'Untitled.docx' },
  })
  return { mutate, mutateAsync, isPending: false, error: null }
}

function deleteMutationSpy() {
  const mutateAsync = vi.fn().mockResolvedValue(undefined)
  return { mutateAsync, isPending: false }
}

function buildRouter(matterId: string) {
  const rootRoute = createRootRoute()
  return createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({
        getParentRoute: () => rootRoute,
        path: '/matters/$matterId',
        component: () => (
          <QueryClientProvider client={new QueryClient()}>
            <MatterRouteView matterId={matterId} platform="web" />
          </QueryClientProvider>
        ),
      }),
      createRoute({
        getParentRoute: () => rootRoute,
        path: '/matters',
        component: () => <div>Matters list</div>,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: [`/matters/${matterId}`] }),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ runs: [] })),
  )
  mocks.useMatterDocuments.mockReturnValue(noDocuments())
  mocks.useUploadMatterDocument.mockReturnValue(uploadMutationSpy())
  mocks.useDeleteMatter.mockReturnValue(deleteMutationSpy())
  mocks.blankDocumentFile.mockImplementation(
    async (name: string) =>
      new File(['x'], `${name}.docx`, {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      }),
  )
  mocks.useNavigate.mockReturnValue(vi.fn())
  mocks.useToast.mockReturnValue({ toast: vi.fn() })
  mocks.useCurrentUser.mockReturnValue({ data: OWNER })
  mocks.useMatter.mockReturnValue({
    isPending: false,
    isError: false,
    isSuccess: true,
    data: sampleMatter(),
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('matter page header', () => {
  it('opens a named document after the upload succeeds', async () => {
    const upload = uploadMutationSpy()
    mocks.useUploadMatterDocument.mockReturnValue(upload)
    const navigate = vi.fn()
    mocks.useNavigate.mockReturnValue(navigate)
    render(<RouterProvider router={buildRouter('mtr_1')} />)

    fireEvent.click(await screen.findByRole('button', { name: 'New document' }))
    const name = await screen.findByRole('textbox', { name: 'Name' })
    expect((name as HTMLInputElement).value).toBe('Untitled document')
    fireEvent.change(name, { target: { value: '  Witness statement ' } })
    fireEvent.submit(name.closest('form') as HTMLFormElement)
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith({
        to: '/matters/$matterId/documents/$documentId',
        params: { matterId: 'mtr_1', documentId: 'doc_1' },
      })
      expect(mocks.blankDocumentFile).toHaveBeenCalledWith('Witness statement')
      expect(upload.mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Witness statement.docx' }),
      )
    })
  })
})

describe('delete matter', () => {
  it('confirms through the overflow menu and states the cascade', async () => {
    const deleteSpy = deleteMutationSpy()
    mocks.useDeleteMatter.mockReturnValue(deleteSpy)
    render(<RouterProvider router={buildRouter('mtr_1')} />)

    fireEvent.click(
      await screen.findByRole('button', { name: 'More matter actions' }),
    )
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Delete matter' }),
    )

    expect(await screen.findByText(/removes 0 documents/i)).toBeTruthy()
    const confirm = screen.getByRole('button', { name: 'Delete matter' })
    fireEvent.click(confirm)
    await waitFor(() => {
      expect(deleteSpy.mutateAsync).toHaveBeenCalledWith('mtr_1')
    })
  })
})
