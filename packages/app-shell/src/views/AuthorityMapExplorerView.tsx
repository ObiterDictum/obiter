import { useEffect, useMemo, useState } from 'react'
import {
  authorityMapExploreResponseSchema,
  type AuthorityMapCatalogItem,
  type AuthorityMapCatalogKind,
  type AuthorityMapExploreResponse,
} from '@obiter/contracts'
import { Button, Input, Skeleton } from '@obiter/ui'
import { apiUrl } from '../lib/api-url'
import { AgentDiagram } from './agent-diagram'

type KindFilter = 'all' | AuthorityMapCatalogKind

type LoadState =
  | { readonly status: 'loading' }
  | { readonly status: 'loaded'; readonly data: AuthorityMapExploreResponse }
  | { readonly status: 'error' }

const KIND_FILTERS: readonly { id: KindFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'concept', label: 'Concepts' },
  { id: 'test', label: 'Tests' },
  { id: 'authority', label: 'Authorities' },
]

function kindBadgeLabel(kind: AuthorityMapCatalogKind): string {
  if (kind === 'concept') return 'Concept'
  if (kind === 'test') return 'Test'
  return 'Authority'
}

function buildExploreUrl(input: {
  query: string
  focusId: string | null
  focusKind: AuthorityMapCatalogKind | null
}): string {
  const params = new URLSearchParams()
  if (input.query.trim()) params.set('q', input.query.trim())
  if (input.focusId) params.set('focusId', input.focusId)
  if (input.focusKind) params.set('focusKind', input.focusKind)
  const qs = params.toString()
  return apiUrl(
    qs
      ? `/api/search/authority-map/explore?${qs}`
      : '/api/search/authority-map/explore',
  )
}

export function AuthorityMapExplorerView({
  initialQuery = '',
  initialFocusId = null,
  initialFocusKind = null,
}: {
  initialQuery?: string
  initialFocusId?: string | null
  initialFocusKind?: AuthorityMapCatalogKind | null
}) {
  const [searchInput, setSearchInput] = useState(initialQuery)
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery)
  const [kindFilter, setKindFilter] = useState<KindFilter>('all')
  const [focus, setFocus] = useState<{
    id: string | null
    kind: AuthorityMapCatalogKind | null
  }>({ id: initialFocusId, kind: initialFocusKind })
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<LoadState>({ status: 'loading' })

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput)
    }, 180)
    return () => clearTimeout(timer)
  }, [searchInput])

  const requestUrl = useMemo(
    () =>
      buildExploreUrl({
        query: debouncedQuery,
        focusId: focus.id,
        focusKind: focus.kind,
      }),
    [debouncedQuery, focus.id, focus.kind],
  )

  useEffect(() => {
    const controller = new AbortController()
    setState((previous) =>
      previous.status === 'loaded' ? previous : { status: 'loading' },
    )
    fetch(requestUrl, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('Authority map could not be loaded.')
        const parsed = authorityMapExploreResponseSchema.parse(
          await response.json(),
        )
        if (!controller.signal.aborted) {
          setState({ status: 'loaded', data: parsed })
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setState({ status: 'error' })
        }
      })
    return () => controller.abort()
  }, [requestUrl, attempt])

  const data = state.status === 'loaded' ? state.data : null
  const visibleCatalog = useMemo<AuthorityMapCatalogItem[]>(() => {
    if (!data) return []
    if (kindFilter === 'all') return data.catalog
    return data.catalog.filter((item) => item.kind === kindFilter)
  }, [data, kindFilter])

  const activeFocusId = focus.id ?? data?.focusedId ?? null

  return (
    <div className="flex h-full min-h-0 flex-col bg-canvas text-ink">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-rule bg-surface px-6 py-4">
        <div className="min-w-0">
          <h1 className="font-serif text-xl font-medium tracking-tight text-ink">
            Authority map
          </h1>
          <p className="mt-0.5 text-meta text-muted">
            Interactive graph of legal concepts, tests, and verified case-law
            connections.
          </p>
        </div>
        {data ? (
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-subtle">
            <span className="rounded-sm border border-rule bg-panel px-2 py-1">
              {data.stats.authorities.toLocaleString()} authorities
            </span>
            <span className="rounded-sm border border-rule bg-panel px-2 py-1">
              {data.stats.concepts.toLocaleString()} concepts
            </span>
            <span className="rounded-sm border border-rule bg-panel px-2 py-1">
              {data.stats.tests.toLocaleString()} tests
            </span>
            <span className="rounded-sm border border-rule bg-panel px-2 py-1">
              {data.stats.edges.toLocaleString()} verified links
            </span>
          </div>
        ) : null}
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="flex min-h-0 flex-col border-b border-rule bg-panel lg:border-r lg:border-b-0">
          <div className="flex flex-col gap-3 border-b border-rule p-4">
            <Input
              aria-label="Search concepts, tests, or authorities"
              placeholder="Search doctrines, tests, or citations…"
              value={searchInput}
              onChange={(event) => {
                setSearchInput(event.target.value)
                setFocus({ id: null, kind: null })
              }}
            />
            <div className="flex flex-wrap gap-1.5">
              {KIND_FILTERS.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => setKindFilter(filter.id)}
                  className={
                    kindFilter === filter.id
                      ? 'cursor-pointer rounded-sm border border-accent bg-accent/15 px-2.5 py-1 text-[11px] font-medium text-ink'
                      : 'cursor-pointer rounded-sm border border-rule bg-surface px-2.5 py-1 text-[11px] text-muted hover:text-ink'
                  }
                >
                  {filter.label}
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {state.status === 'loading' ? (
              <div className="flex flex-col gap-2 p-2" aria-busy="true">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : visibleCatalog.length === 0 ? (
              <p className="p-3 text-meta text-muted">
                No matching concepts, tests, or authorities found.
              </p>
            ) : (
              <ul className="flex flex-col gap-1">
                {visibleCatalog.map((item) => {
                  const selected = item.id === activeFocusId
                  return (
                    <li key={`${item.kind}:${item.id}`}>
                      <button
                        type="button"
                        onClick={() =>
                          setFocus({ id: item.id, kind: item.kind })
                        }
                        className={
                          selected
                            ? 'flex w-full cursor-pointer flex-col gap-0.5 rounded-sm border border-accent bg-accent/10 px-3 py-2 text-left'
                            : 'flex w-full cursor-pointer flex-col gap-0.5 rounded-sm border border-transparent px-3 py-2 text-left hover:border-rule hover:bg-surface'
                        }
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[13px] font-medium text-ink">
                            {item.label}
                          </span>
                          <span className="shrink-0 font-mono text-[10px] text-subtle">
                            {item.edgeCount}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[11px] text-muted">
                            {item.subtitle ?? kindBadgeLabel(item.kind)}
                          </span>
                          <span className="shrink-0 rounded-sm border border-rule px-1.5 py-0.2 text-[10px] uppercase tracking-wider text-subtle">
                            {kindBadgeLabel(item.kind)}
                          </span>
                        </div>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </aside>

        <main className="flex min-h-0 flex-1 flex-col overflow-hidden p-4">
          {state.status === 'loading' ? (
            <div className="flex flex-1 flex-col gap-4" aria-busy="true">
              <Skeleton className="h-8 w-72" />
              <Skeleton className="flex-1 w-full" />
            </div>
          ) : state.status === 'error' ? (
            <div className="flex flex-col items-start gap-3 rounded-sm border border-rule bg-surface p-6">
              <p className="text-meta text-muted">
                The authority map could not be loaded right now.
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setAttempt((count) => count + 1)}
              >
                Retry
              </Button>
            </div>
          ) : !data?.available ? (
            <div className="rounded-sm border border-rule bg-surface p-6">
              <p className="text-meta text-muted">
                The authority map is not configured in this environment yet.
              </p>
            </div>
          ) : data.diagram ? (
            <AgentDiagram
              key={data.focusedId ?? data.diagram.title}
              fullHeight
              block={data.diagram}
              run={{
                id: `authority-map-explore-${data.focusedId ?? 'default'}`,
                matterId: null,
                evidence: data.evidence,
              }}
            />
          ) : (
            <div className="rounded-sm border border-rule bg-surface p-6">
              <p className="text-meta text-muted">
                Select a concept, legal test, or authority on the left to
                explore its verified map.
              </p>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
