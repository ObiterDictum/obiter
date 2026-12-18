import { lazy } from 'react'
import { preloadable } from '../route-preload'

export const documentDetailModule = preloadable(
  () => import('@obiter/app-shell/views/document-detail'),
)
export const redactionRunsRegionModule = preloadable(
  () => import('@obiter/redact-ui/runs-region'),
)

let routeWarmupScheduled = false

export function warmRouteChunks() {
  if (routeWarmupScheduled) return
  routeWarmupScheduled = true
  const imports = [
    documentDetailModule,
    redactionRunsRegionModule,
    () => import('@obiter/app-shell/views/matter-detail'),
    () => import('@obiter/app-shell/views/matters'),
    () => import('../../../pages/search'),
    () => import('../../../pages/verify'),
    () => import('@obiter/app-shell/views/case-law-document'),
    () => import('@obiter/app-shell/views/legislation-route'),
    () => import('@obiter/redact-ui/runs'),
    () => import('@obiter/redact-ui/review'),
    () => import('@obiter/app-shell/views/settings'),
    () => import('@obiter/app-shell/views/playbooks'),
    () => import('@obiter/app-shell/views/agent-window'),
    () => import('@obiter/app-shell/views/authority-map-explorer'),
  ]
  const scheduleNext = () => {
    const next = imports.shift()
    if (!next) return
    window.requestIdleCallback(
      () => {
        void next().then(scheduleNext, (error: unknown) => {
          console.error('Unable to warm desktop route', error)
          scheduleNext()
        })
      },
      { timeout: 1000 },
    )
  }
  scheduleNext()
}

export const CaseLawDocumentView = lazy(async () => ({
  default: (await import('@obiter/app-shell/views/case-law-document'))
    .CaseLawDocumentView,
}))
export const LegislationRouteView = lazy(async () => ({
  default: (await import('@obiter/app-shell/views/legislation-route'))
    .LegislationRouteView,
}))
export const MatterRouteView = lazy(async () => ({
  default: (await import('@obiter/app-shell/views/matter-detail'))
    .MatterRouteView,
}))
export const MattersRouteView = lazy(async () => ({
  default: (await import('@obiter/app-shell/views/matters')).MattersRouteView,
}))
export const SettingsRouteView = lazy(async () => ({
  default: (await import('@obiter/app-shell/views/settings')).SettingsRouteView,
}))
export const PlaybooksRouteView = lazy(async () => ({
  default: (await import('@obiter/app-shell/views/playbooks'))
    .PlaybooksRouteView,
}))
export const RedactionRunsView = lazy(async () => ({
  default: (await import('@obiter/redact-ui/runs')).RedactionRunsView,
}))
export const RedactionReviewView = lazy(async () => ({
  default: (await import('@obiter/redact-ui/review')).RedactionReviewView,
}))
export const DesktopSearchPage = lazy(async () => ({
  default: (await import('../../../pages/search')).DesktopSearchPage,
}))
export const AuthorityMapExplorerView = lazy(async () => ({
  default: (await import('@obiter/app-shell/views/authority-map-explorer'))
    .AuthorityMapExplorerView,
}))
export const DesktopVerifyPage = lazy(async () => ({
  default: (await import('../../../pages/verify')).DesktopVerifyRoute,
}))
export const MatterVerifyView = lazy(async () => ({
  default: (await import('@obiter/app-shell/views/verify')).VerifyRouteView,
}))
export const AgentWindowView = lazy(async () => ({
  default: (await import('@obiter/app-shell/views/agent-window'))
    .AgentWindowView,
}))

export function RouteLoading() {
  return (
    <p
      className="px-12 py-14 text-meta text-muted max-compact:px-8"
      role="status"
    >
      Loading…
    </p>
  )
}
