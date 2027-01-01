import '@obiter/test-dom'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../scripts/test/vitest-compat'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '@obiter/ui'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  useSearch,
} from '@tanstack/react-router'
import type { VerificationRun } from '@obiter/contracts'
import type { MatterRecord } from './matters'
import type { RedactionRunListItem } from './redaction-runs'
import { HomeRouteView } from './views/home'

const mocks = vi.hoisted(() => ({
  useMattersList: vi.fn(),
  useCurrentUser: vi.fn(),
  useRedactionRunsList: vi.fn(),
  useOrganisationVerificationRuns: vi.fn(),
  useVerificationRunDocuments: vi.fn(),
  useVerificationFindings: vi.fn(),
  useRecentlyOpenedDocument: vi.fn(),
  useOrganisationMembers: vi.fn(),
  useOrganisationInvites: vi.fn(),
}))

const mattersModule = { ...(await import('./matters')) }
mock.module('./matters', () => ({
  ...mattersModule,
  useMattersList: mocks.useMattersList,
}))

const currentUserModule = { ...(await import('./current-user')) }
mock.module('./current-user', () => ({
  ...currentUserModule,
  useCurrentUser: mocks.useCurrentUser,
}))

const redactionRunsModule = { ...(await import('./redaction-runs')) }
mock.module('./redaction-runs', () => ({
  ...redactionRunsModule,
  useRedactionRunsList: mocks.useRedactionRunsList,
}))

const documentsModule = { ...(await import('./documents')) }
mock.module('./documents', () => ({
  ...documentsModule,
  useRecentlyOpenedDocument: mocks.useRecentlyOpenedDocument,
}))

const verificationRunsModule = { ...(await import('./verification-runs')) }
mock.module('./verification-runs', () => ({
  ...verificationRunsModule,
  useOrganisationVerificationRuns: mocks.useOrganisationVerificationRuns,
  useVerificationRunDocuments: mocks.useVerificationRunDocuments,
  useVerificationFindings: mocks.useVerificationFindings,
}))

const membershipModule = { ...(await import('./organisation-membership')) }
mock.module('./organisation-membership', () => ({
  ...membershipModule,
  useOrganisationMembers: mocks.useOrganisationMembers,
  useOrganisationInvites: mocks.useOrganisationInvites,
}))

const ME = {
  user: {
    id: 'usr_1',
    email: 'lex@obiter.dev',
    name: 'Lex Obiter',
    role: 'owner' as const,
  },
  organisation: {
    id: 'org_1',
    name: 'Obiter Legal',
    plan: 'private_beta' as const,
  },
}

const MEMBER_ME = {
  id: 'usr_1',
  email: 'lex@obiter.dev',
  name: 'Lex Obiter',
  role: 'owner' as const,
}

function matter(
  id: string,
  overrides: Partial<MatterRecord> = {},
): MatterRecord {
  return {
    id,
    organisationId: 'org_1',
    name: `Matter ${id}`,
    description: null,
    primaryJurisdiction: 'England & Wales',
    secondaryJurisdictions: [],
    legalDomains: [],
    clientReference: `REF-${id}`,
    status: 'active',
    createdBy: 'usr_1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-10-26T09:00:00.000Z',
    deletedAt: null,
    deletedBy: null,
    ...overrides,
  }
}

function mattersState(
  state: 'loading' | 'error' | 'success',
  data?: MatterRecord[],
) {
  return {
    isPending: state === 'loading',
    isLoading: state === 'loading',
    isError: state === 'error',
    isSuccess: state === 'success',
    data,
  }
}

function runsState(runs: RedactionRunListItem[] = [], loading = false) {
  return {
    isPending: loading,
    isLoading: loading,
    isError: false,
    error: null,
    data: loading ? undefined : { runs },
  }
}

function verificationState(runs: VerificationRun[] = [], loading = false) {
  return {
    runs,
    isPending: loading,
    isError: false,
    error: null,
    hasNextPage: false,
  }
}

function SearchQueryProbe() {
  const search = useSearch({ strict: false }) as { q?: string }
  return <p data-testid="search-query">{search.q ?? ''}</p>
}

function buildRouter() {
  const rootRoute = createRootRoute()
  const routes = [
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <HomeRouteView platform="web" />,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/matters',
      component: () => null,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/matters/$matterId',
      component: () => null,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/matters/$matterId/documents/$documentId',
      component: () => null,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/redact',
      component: () => null,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/redact/$runId',
      component: () => null,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/verify',
      component: () => null,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/search',
      component: SearchQueryProbe,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/settings',
      component: () => null,
    }),
  ]
  return createRouter({
    routeTree: rootRoute.addChildren(routes),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
}

function renderHome(client = new QueryClient()) {
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <RouterProvider router={buildRouter()} />
      </ToastProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  window.sessionStorage.clear()
  window.localStorage.clear()
  mocks.useCurrentUser.mockReturnValue({ data: ME })
  mocks.useMattersList.mockReturnValue(
    mattersState('success', [matter('mtr_0')]),
  )
  mocks.useRedactionRunsList.mockReturnValue(runsState())
  mocks.useOrganisationVerificationRuns.mockReturnValue(verificationState())
  mocks.useVerificationRunDocuments.mockReturnValue(new Map())
  mocks.useVerificationFindings.mockReturnValue({
    findings: [],
    isPending: false,
    isError: false,
    error: null,
  })
  mocks.useRecentlyOpenedDocument.mockReturnValue({ data: null })
  mocks.useOrganisationMembers.mockReturnValue({ data: [MEMBER_ME] })
  mocks.useOrganisationInvites.mockReturnValue({ data: [] })
})

afterEach(() => {
  cleanup()
})

describe('HomeRouteView — organisation-less state', () => {
  const ORGLESS_ME = {
    user: {
      id: 'usr_2',
      email: 'new@obiter.dev',
      name: 'New User',
      role: null,
    },
    organisation: null,
  }

  it('renders the dashboard without Settings-required gating on a personal workspace', async () => {
    mocks.useCurrentUser.mockReturnValue({ data: ORGLESS_ME })
    mocks.useMattersList.mockReturnValue(mattersState('loading'))
    renderHome()

    await waitFor(() => {
      expect(
        screen.getByRole('heading', {
          name: /Good (morning|afternoon|evening), New/,
        }),
      ).toBeTruthy()
    })
    expect(screen.getByRole('link', { name: 'Start redaction' })).toBeTruthy()
    expect(
      screen.queryByRole('button', { name: /create organisation/i }),
    ).toBeNull()
    expect(screen.queryByText(/Create an organisation in Settings/i)).toBeNull()
  })
})
