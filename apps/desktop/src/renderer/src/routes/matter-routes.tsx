import {
  currentUserQueryOptions,
  guardAuth,
  matterDocumentsQueryOptions,
  matterQueryOptions,
  mattersListQueryOptions,
  prefetchDocumentRouteData,
  prefetchVerifyData,
  useMatterTabsOptional,
} from '@obiter/app-shell'
import { createRoute, useNavigate } from '@tanstack/react-router'
import { Suspense, use } from 'react'
import {
  MatterRouteView,
  MattersRouteView,
  MatterVerifyView,
  RedactionReviewView,
  RouteLoading,
  documentDetailModule,
  redactionRunsRegionModule,
} from './lazy-views'
import { rootRoute } from './root-route'

const mattersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'matters',
  loader: async ({ context, location }) => {
    await guardAuth(location, () =>
      context.queryClient.ensureQueryData(currentUserQueryOptions()),
    )
    await guardAuth(location, () =>
      context.queryClient.ensureQueryData(mattersListQueryOptions()),
    )
  },
  component: DesktopMattersRoute,
})

function DesktopMattersRoute() {
  return (
    <Suspense fallback={<RouteLoading />}>
      <MattersRouteView platform="desktop" />
    </Suspense>
  )
}

const matterDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'matters/$matterId',
  loader: async ({ context, params, location }) => {
    await guardAuth(location, () =>
      context.queryClient.ensureQueryData(currentUserQueryOptions()),
    )
    await guardAuth(location, () =>
      context.queryClient.ensureQueryData(matterQueryOptions(params.matterId)),
    )
    await context.queryClient.prefetchQuery(
      matterDocumentsQueryOptions(params.matterId),
    )
  },
  component: DesktopMatterDetailRoute,
})

function DesktopMatterDetailRoute() {
  const { matterId } = matterDetailRoute.useParams()

  return (
    <Suspense fallback={<RouteLoading />}>
      <MatterRouteView matterId={matterId} platform="desktop" />
    </Suspense>
  )
}

const documentDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'matters/$matterId/documents/$documentId',
  loader: ({ context, params, location }) =>
    prefetchDocumentRouteData(
      context.queryClient,
      location,
      params.matterId,
      params.documentId,
    ),
  component: DesktopDocumentDetailRoute,
})

function DesktopDocumentDetailRoute() {
  const { matterId, documentId } = documentDetailRoute.useParams()

  return (
    <Suspense fallback={<RouteLoading />}>
      <DesktopDocumentDetail matterId={matterId} documentId={documentId} />
    </Suspense>
  )
}

function DesktopDocumentDetail({
  matterId,
  documentId,
}: {
  matterId: string
  documentId: string
}) {
  const navigate = useNavigate()
  const tabs = useMatterTabsOptional()
  const { DocumentDetailLayoutView } = use(documentDetailModule())
  const { RedactionRunsRegion } = use(redactionRunsRegionModule())

  return (
    <DocumentDetailLayoutView
      matterId={matterId}
      documentId={documentId}
      onDocumentEdited={tabs?.promoteActive}
      redactionRunsRegion={
        <RedactionRunsRegion
          documentId={documentId}
          onOpenRun={(runId) =>
            navigate({ to: '/redact/$runId', params: { runId } })
          }
        />
      }
    />
  )
}

const matterVerifyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'matters/$matterId/verify',
  loader: async ({ context, location }) => {
    await prefetchVerifyData(context.queryClient, location)
  },
  component: DesktopMatterVerifyRoute,
})

function DesktopMatterVerifyRoute() {
  const { matterId } = matterVerifyRoute.useParams()
  return (
    <Suspense fallback={<RouteLoading />}>
      <MatterVerifyView matterId={matterId} />
    </Suspense>
  )
}

const matterRedactReviewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'matters/$matterId/redact/$runId',
  component: DesktopMatterRedactionReviewRoute,
})

function DesktopMatterRedactionReviewRoute() {
  const { matterId, runId } = matterRedactReviewRoute.useParams()
  const navigate = useNavigate()
  return (
    <Suspense fallback={<RouteLoading />}>
      <RedactionReviewView
        runId={runId}
        onOpenRun={(replacementRunId) =>
          navigate({
            to: '/matters/$matterId/redact/$runId',
            params: { matterId, runId: replacementRunId },
          })
        }
        onBack={() =>
          navigate({ to: '/matters/$matterId', params: { matterId } })
        }
        onOpenDocument={({ documentId }) => {
          void navigate({
            to: '/matters/$matterId/documents/$documentId',
            params: { matterId, documentId },
          })
        }}
      />
    </Suspense>
  )
}

export const matterRoutes = [
  mattersRoute,
  matterDetailRoute,
  documentDetailRoute,
  matterVerifyRoute,
  matterRedactReviewRoute,
] as const
