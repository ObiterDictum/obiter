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
import { ToastProvider } from '@obiter/ui'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useRouterState,
} from '@tanstack/react-router'
import type { MatterDocumentRecord } from './documents'

const mocks = vi.hoisted(() => ({
  documents: [] as MatterDocumentRecord[],
  verified: [] as string[],
  redacted: [] as string[],
  promotionRenders: 0,
}))

const matter = {
  id: 'mtr_1',
  organisationId: 'org_1',
  name: 'Smith v Jones Lettings Ltd',
  description: null,
  primaryJurisdiction: 'England & Wales',
  secondaryJurisdictions: [],
  legalDomains: [],
  clientReference: 'HP-2026-0412',
  status: 'active' as const,
  createdBy: 'usr_1',
  createdAt: '2026-10-01T09:00:00.000Z',
  updatedAt: '2026-10-02T09:00:00.000Z',
  deletedAt: null,
  deletedBy: null,
}

function documentFixture(id: string, filename: string): MatterDocumentRecord {
  return {
    id,
    organisationId: 'org_1',
    matterId: 'mtr_1',
    currentVersionId: `ver_${id}`,
    logicalKey: id,
    createdBy: 'usr_1',
    createdAt: '2026-10-01T09:00:00.000Z',
    updatedAt: '2026-10-02T09:00:00.000Z',
    deletedAt: null,
    deletedBy: null,
    currentVersion: {
      id: `ver_${id}`,
      organisationId: 'org_1',
      matterId: 'mtr_1',
      matterDocumentId: id,
      filename,
      fileType: 'docx',
      sizeBytes: '1024',
      objectKey: `docs/${id}`,
      textObjectKey: null,
      documentStatus: 'ready',
      failureReason: null,
      versionNumber: 1,
      contentSha256: 'sha',
      syncState: 'synced',
      createdBy: 'usr_1',
      createdAt: '2026-10-01T09:00:00.000Z',
      updatedAt: '2026-10-02T09:00:00.000Z',
    },
  }
}

const currentUserModule = { ...(await import('./current-user')) }
mock.module('./current-user', () => ({
  ...currentUserModule,
  useCurrentUser: () => ({
    data: {
      user: {
        id: 'usr_1',
        name: 'Lex',
        email: 'lex@obiter.dev',
        role: 'owner',
      },
      organisation: { id: 'org_1', name: 'Chambers', plan: 'private_beta' },
    },
  }),
}))

const mattersModule = { ...(await import('./matters')) }
mock.module('./matters', () => ({
  ...mattersModule,
  useMatter: () => ({ data: matter, isPending: false }),
}))

const documentsModule = { ...(await import('./documents')) }
mock.module('./documents', () => ({
  ...documentsModule,
  useMatterDocuments: () => ({ data: mocks.documents, isPending: false }),
  useDocument: () => ({ isPending: true }),
}))

const redactionModule = { ...(await import('./redaction-runs')) }
mock.module('./redaction-runs', () => ({
  ...redactionModule,
  useRedactionRunsList: () => ({ data: { runs: [] }, isPending: false }),
  useCreateMatterRedactionRun: () => ({
    mutateAsync: async (documentId: string) => {
      mocks.redacted.push(documentId)
      return { run: { id: 'red_1' } }
    },
  }),
}))

const verificationModule = { ...(await import('./verification-runs')) }
mock.module('./verification-runs', () => ({
  ...verificationModule,
  useOrganisationVerificationRuns: () => ({
    runs: [],
    isPending: false,
    isError: false,
  }),
  useCreateVerificationRun: (documentId: string) => ({
    isPending: false,
    mutate: (versionId: string, options?: { onSuccess?: () => void }) => {
      mocks.verified.push(`${documentId}:${versionId}`)
      options?.onSuccess?.()
    },
  }),
}))

const { ContentsPanel } = await import('./contents-panel')
const { MatterTabsPane } = await import('./matter-split')
await import('./matter-tab-strip')
await import('./matter-split-side')
const { MatterPreviewProvider } = await import('./matter-preview')
const { useMatterTabs } = await import('./matter-tabs-state')
const { setPreferredEditor } = await import('./preferred-editor')

function PromotionControl() {
  const tabs = useMatterTabs()
  mocks.promotionRenders += 1
  return <button onClick={tabs.promoteActive}>Mark document edited</button>
}

function Pane({ platform }: { platform: 'web' | 'desktop' }) {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  return (
    <MatterPreviewProvider>
      <div className="flex">
        <ContentsPanel section="matters" pathname={pathname} overlay={false} />
        <MatterTabsPane
          matterId="mtr_1"
          userId="usr_1"
          platform={platform}
          compact={false}
        >
          <p data-testid="page">{pathname}</p>
          <input aria-label="Note" />
          <PromotionControl />
        </MatterTabsPane>
      </div>
    </MatterPreviewProvider>
  )
}

function renderPane(path: string, platform: 'web' | 'desktop' = 'web') {
  const rootRoute = createRootRoute()
  const component = () => <Pane platform={platform} />
  const router = createRouter({
    routeTree: rootRoute.addChildren(
      [
        '/matters/$matterId',
        '/matters/$matterId/documents/$documentId',
        '/matters/$matterId/verify',
        '/matters/$matterId/redact/$runId',
      ].map((routePath) =>
        createRoute({
          getParentRoute: () => rootRoute,
          path: routePath,
          component,
        }),
      ),
    ),
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient: new QueryClient() },
  })
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  )
  return { ...view, router }
}

function openTabs() {
  return Array.from(
    document.querySelectorAll('[aria-label="Open in this matter"] [draggable]'),
  ).map((element) => element.textContent ?? '')
}

function pagePath() {
  return screen.getByTestId('page').textContent
}

beforeEach(() => {
  mocks.documents = [
    documentFixture('doc_1', 'Defence.docx'),
    documentFixture('doc_2', 'Witness.docx'),
    documentFixture('doc_3', 'Advice.docx'),
  ]
  mocks.verified = []
  mocks.redacted = []
  mocks.promotionRenders = 0
  window.localStorage.clear()
})

afterEach(() => {
  cleanup()
  setPreferredEditor('obiter')
  window.localStorage.clear()
})

describe('matter tab strip', () => {
  it('starts a verify run for the open document and opens the Verify tab', async () => {
    renderPane('/matters/mtr_1/documents/doc_1')
    await waitFor(() => expect(openTabs()).toHaveLength(2))
    fireEvent.click(
      await screen.findByRole('button', { name: 'New in this matter' }),
    )
    fireEvent.click(
      await screen.findByRole('menuitem', { name: /Verify Defence.docx/ }),
    )
    await waitFor(() => expect(mocks.verified).toEqual(['doc_1:ver_doc_1']))
    await waitFor(() => expect(pagePath()).toBe('/matters/mtr_1/verify'))
    expect(openTabs().join(' ')).toContain('Verify')
  })

  it('starts a redaction run for the open document and opens its tab', async () => {
    renderPane('/matters/mtr_1/documents/doc_3')
    await waitFor(() => expect(openTabs()).toHaveLength(2))
    fireEvent.click(
      await screen.findByRole('button', { name: 'New in this matter' }),
    )
    fireEvent.click(
      await screen.findByRole('menuitem', { name: /Redact Advice.docx/ }),
    )
    await waitFor(() => expect(mocks.redacted).toEqual(['doc_3']))
    await waitFor(() => expect(pagePath()).toBe('/matters/mtr_1/redact/red_1'))
    expect(openTabs().join(' ')).toContain('Advice.docx')
  })
})
