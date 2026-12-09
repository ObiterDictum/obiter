import { currentUserQueryOptions, guardAuth } from '@obiter/app-shell'
import { AuthorityMapExplorerView } from '@obiter/app-shell/views/authority-map-explorer'
import type { AuthorityMapCatalogKind } from '@obiter/contracts'
import { createFileRoute } from '@tanstack/react-router'
import { caseLawRobotsHead } from '../../http-policy.mjs'

interface MapSearchParams {
  q?: string
  focusId?: string
  focusKind?: AuthorityMapCatalogKind
}

function validateMapSearch(search: Record<string, unknown>): MapSearchParams {
  const result: MapSearchParams = {}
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
}

export const Route = createFileRoute('/map')({
  head: caseLawRobotsHead,
  beforeLoad: ({ context, location }) =>
    guardAuth(location, () =>
      context.queryClient.ensureQueryData(currentUserQueryOptions()),
    ),
  validateSearch: validateMapSearch,
  component: AuthorityMapRouteComponent,
})

function AuthorityMapRouteComponent() {
  const { q, focusId, focusKind } = Route.useSearch()
  return (
    <AuthorityMapExplorerView
      initialQuery={q ?? ''}
      initialFocusId={focusId ?? null}
      initialFocusKind={focusKind ?? null}
    />
  )
}
