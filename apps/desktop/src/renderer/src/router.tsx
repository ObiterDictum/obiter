import {
  HomeRouteView,
  caseLawDocumentQueryOptions,
  createCanonicalCasePath,
  currentUserQueryOptions,
  guardAuth,
  prefetchHomeData,
  prefetchLegislationPage,
  prefetchPlaybooksData,
  resolveCaseDocumentIdFromSlug,
  validateLegalSearchSearch,
  validateSettingsSearch,
} from '@obiter/app-shell'
import type { QueryClient } from '@tanstack/react-query'
import {
  createHashHistory,
  createRoute,
  createRouter,
  redirect,
  useNavigate,
} from '@tanstack/react-router'
import { Suspense, useEffect } from 'react'
import { authRoutes } from './routes/auth-routes'
import {
  AgentWindowView,
  AuthorityMapExplorerView,
  CaseLawDocumentView,
  DesktopSearchPage,
  DesktopVerifyPage,
  LegislationRouteView,
  PlaybooksRouteView,
  RedactionReviewView,
  RedactionRunsView,
  RouteLoading,
  SettingsRouteView,
  warmRouteChunks,
} from './routes/lazy-views'
import { matterRoutes } from './routes/matter-routes'
import { rootRoute } from './routes/root-route'

export const DESKTOP_SHARED_VIEW_PATHS = [
  '/',
  '/workspace',
  '/matters',
  '/matters/$matterId',
  '/matters/$matterId/documents/$documentId',
  '/matters/$matterId/verify',
  '/matters/$matterId/redact/$runId',
  '/redact',
  '/redact/$runId',
  '/search',
  '/map',
  '/request-access/setup',
  '/settings',
  '/agent',
  '/agent/$sessionId',
  '/verify',
  '/playbooks',
  '/cases/$caseId',
  '/case/$caseSlug',
  '/ln/$',
  '/sign-in',
  '/sign-up',
  '/request-access',
  '/request-access/confirm',
  '/invites/accept',
  '/forgot-password',
  '/reset-password',
] as const

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  loader: async ({ context }) => {
    await prefetchHomeData(context.queryClient)
  },
  component: DesktopHomeRoute,
})

function DesktopHomeRoute() {
  useEffect(warmRouteChunks, [])
  return <HomeRouteView platform="desktop" />
}

const workspaceRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'workspace',
  beforeLoad: () => {
    throw redirect({ to: '/' })
  },
})

const redactRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'redact',
  component: DesktopRedactionRunsRoute,
})

function DesktopRedactionRunsRoute() {
  const navigate = useNavigate()
  return (
    <Suspense fallback={<RouteLoading />}>
      <RedactionRunsView
        onOpenRun={(runId) =>
          navigate({ to: '/redact/$runId', params: { runId } })
        }
        onOpenDocument={({ matterId, documentId }) => {
          void navigate({
            to: '/matters/$matterId/documents/$documentId',
            params: { matterId, documentId },
          })
        }}
      />
    </Suspense>
  )
}

const redactReviewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'redact/$runId',
  component: DesktopRedactionReviewRoute,
})

function DesktopRedactionReviewRoute() {
  const { runId } = redactReviewRoute.useParams()
  const navigate = useNavigate()
  return (
    <Suspense fallback={<RouteLoading />}>
      <RedactionReviewView
        runId={runId}
        onOpenRun={(replacementRunId) =>
          navigate({
            to: '/redact/$runId',
            params: { runId: replacementRunId },
          })
        }
        onBack={() => void navigate({ to: '/redact' })}
        onOpenDocument={({ matterId, documentId }) => {
          void navigate({
            to: '/matters/$matterId/documents/$documentId',
            params: { matterId, documentId },
          })
        }}
      />
    </Suspense>
  )
}

const searchRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'search',
  validateSearch: validateLegalSearchSearch,
  component: DesktopSearchRoute,
})

function DesktopSearchRoute() {
  return (
    <Suspense fallback={<RouteLoading />}>
      <DesktopSearchPage />
    </Suspense>
  )
}

interface DesktopMapSearch {
  q?: string
  focusId?: string
  focusKind?: 'concept' | 'test' | 'authority'
}

const mapRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'map',
  validateSearch: (search: Record<string, unknown>): DesktopMapSearch => {
    const result: DesktopMapSearch = {}
    if (typeof search.q === 'string' && search.q.trim()) {
      result.q = search.q.trim()
    }
    if (typeof search.focusId === 'string' && search.focusId.trim()) {
      result.focusId = search.focusId.trim()
    }
    if (
      search.focusKind === 'concept' ||
      search.focusKind === 'test' ||
      search.focusKind === 'authority'
    ) {
      result.focusKind = search.focusKind
    }
    return result
  },
  component: DesktopMapRoute,
})

function DesktopMapRoute() {
  const search = mapRoute.useSearch()
  return (
    <Suspense fallback={<RouteLoading />}>
      <AuthorityMapExplorerView
        initialQuery={search.q ?? ''}
        initialFocusId={search.focusId ?? null}
        initialFocusKind={search.focusKind ?? null}
      />
    </Suspense>
  )
}

const verifyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'verify',
  component: DesktopVerifyRoute,
})

function DesktopVerifyRoute() {
  return (
    <Suspense fallback={<RouteLoading />}>
      <DesktopVerifyPage />
    </Suspense>
  )
}

const playbooksRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'playbooks',
  loader: async ({ context, location }) => {
    await prefetchPlaybooksData(context.queryClient, location)
  },
  component: DesktopPlaybooksRoute,
})

function DesktopPlaybooksRoute() {
  return (
    <Suspense fallback={<RouteLoading />}>
      <PlaybooksRouteView />
    </Suspense>
  )
}

function DesktopAgentRoute() {
  return (
    <Suspense fallback={<RouteLoading />}>
      <AgentWindowView />
    </Suspense>
  )
}

const agentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'agent',
  loader: async ({ context, location }) => {
    await guardAuth(location, () =>
      context.queryClient.ensureQueryData(currentUserQueryOptions()),
    )
  },
  component: DesktopAgentRoute,
})

const agentSessionRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'agent/$sessionId',
  loader: async ({ context, location }) => {
    await guardAuth(location, () =>
      context.queryClient.ensureQueryData(currentUserQueryOptions()),
    )
  },
  component: DesktopAgentRoute,
})

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'settings',
  validateSearch: validateSettingsSearch,
  loader: async ({ context, location }) => {
    await guardAuth(location, () =>
      context.queryClient.ensureQueryData(currentUserQueryOptions()),
    )
  },
  component: DesktopSettingsRoute,
})

function DesktopSettingsRoute() {
  return (
    <Suspense fallback={<RouteLoading />}>
      <SettingsRouteView />
    </Suspense>
  )
}

const casesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'cases/$caseId',
  loader: async ({ context, params }) => {
    const response = await context.queryClient.ensureQueryData(
      caseLawDocumentQueryOptions(params.caseId),
    )
    const canonicalPath = createCanonicalCasePath(response.document)
    const caseSlug = canonicalPath.replace(/^\/case\//, '')
    throw redirect({ to: '/case/$caseSlug', params: { caseSlug } })
  },
  component: DesktopCasesRedirectRoute,
})

function DesktopCasesRedirectRoute() {
  return null
}

const caseSlugRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'case/$caseSlug',
  loader: ({ context, params }) => {
    const caseId = resolveCaseDocumentIdFromSlug(params.caseSlug)
    return context.queryClient.prefetchQuery(
      caseLawDocumentQueryOptions(caseId),
    )
  },
  component: DesktopCaseSlugRoute,
})

function DesktopCaseSlugRoute() {
  const { caseSlug } = caseSlugRoute.useParams()
  const caseId = resolveCaseDocumentIdFromSlug(caseSlug)
  return (
    <Suspense fallback={<RouteLoading />}>
      <CaseLawDocumentView caseId={caseId} />
    </Suspense>
  )
}

const legislationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'ln/$',
  beforeLoad: ({ context, location }) =>
    guardAuth(location, () =>
      context.queryClient.ensureQueryData(currentUserQueryOptions()),
    ),
  loader: ({ context, location, params }) => {
    const provisionPath = params._splat
    if (!provisionPath) {
      throw new Error('Legislation provision path is missing.')
    }
    return guardAuth(location, async () => {
      await prefetchLegislationPage(context.queryClient, provisionPath)
    })
  },
  component: DesktopLegislationRoute,
})

function DesktopLegislationRoute() {
  const { _splat: provisionPath } = legislationRoute.useParams()
  if (!provisionPath) {
    throw new Error('Legislation provision path is missing.')
  }
  return (
    <Suspense fallback={<RouteLoading />}>
      <LegislationRouteView path={provisionPath} />
    </Suspense>
  )
}

const routeTree = rootRoute.addChildren([
  indexRoute,
  workspaceRoute,
  ...matterRoutes,
  redactRoute,
  redactReviewRoute,
  searchRoute,
  mapRoute,
  verifyRoute,
  playbooksRoute,
  settingsRoute,
  agentRoute,
  agentSessionRoute,
  casesRoute,
  caseSlugRoute,
  legislationRoute,
  ...authRoutes,
])

export function createAppRouter(queryClient: QueryClient) {
  return createRouter({
    routeTree,
    history: createHashHistory(),
    context: {
      queryClient,
    },
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
    scrollRestoration: true,
  })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>
  }
}
