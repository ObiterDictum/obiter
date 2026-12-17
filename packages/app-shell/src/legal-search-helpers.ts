import {
  useEffect,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react'
import { apiUrl } from './lib/api-url'
import { getDesktopAuthToken } from './lib/auth-token'
import { readDesktopBridge } from './lib/desktop-bridge'
import { caseResultLocation } from './case-navigation'
import { provisionResultLocation } from './legislation-navigation'
import {
  isInteractiveTarget,
  type LegalSearchFetchResponse,
  type LegalSearchRequestFilters,
  type LegalSearchState,
} from './components/search'
import type {
  SearchResultRow,
  SearchResultType,
} from './components/search/searchResultRows'
import { mergeLegalSearchPage } from './legal-search-pagination'
import {
  isTextEntryTarget,
  readSearchErrorMessage,
} from './legal-search-runtime'
import {
  LEGAL_SEARCH_HYDRATION_MAX_POLLS,
  createLegalSearchFetchRequest,
} from './legal-search-state'
import {
  legalSearchUrl,
  legalSearchUrlKey,
  type LegalSearchUrl,
} from './legal-search-url'

export type LegalSearchFetchOutcome =
  | { readonly status: 'aborted' }
  | { readonly status: 'http-error'; readonly message: string }
  | { readonly status: 'network-error' }
  | { readonly status: 'ok'; readonly body: LegalSearchFetchResponse }

export async function fetchLegalSearchPage(
  trimmedQuery: string,
  searchFilters: LegalSearchRequestFilters,
  signal: AbortSignal,
  page?: number,
): Promise<LegalSearchFetchOutcome> {
  try {
    const token = readDesktopBridge() ? await getDesktopAuthToken() : null
    if (signal.aborted) return { status: 'aborted' }
    const response = await fetch(apiUrl('/api/search/fetch'), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal,
      body: JSON.stringify({
        ...createLegalSearchFetchRequest(trimmedQuery, searchFilters),
        ...(page === undefined ? {} : { page }),
      }),
    })
    if (!response.ok) {
      return {
        status: 'http-error',
        message: await readSearchErrorMessage(response),
      }
    }
    // SAFETY: non-ok responses return early above; /api/search/fetch returns LegalSearchFetchResponse per the search API contract.
    const body = (await response.json()) as LegalSearchFetchResponse
    return { status: 'ok', body }
  } catch {
    if (signal.aborted) return { status: 'aborted' }
    return { status: 'network-error' }
  }
}

export function buildEmptyLegalSearchState(params: {
  readonly query: string
  readonly body: LegalSearchFetchResponse
  readonly browse: { courtLabel: string } | undefined
  readonly hydrationAttempt: number
  readonly willPoll: boolean
}): LegalSearchState {
  const { query, body, browse, hydrationAttempt, willPoll } = params
  const diagnostics = body.diagnostics
  const outcome =
    body.outcome ?? (body.hydrationQueued ? 'hydration_queued' : 'no_match')
  return {
    status: 'empty',
    query,
    outcome,
    hydrationQueued: body.hydrationQueued,
    browse,
    legislationNote: diagnostics?.legislationNote,
    legislationNotHeld: diagnostics?.legislationNotHeld === true,
    legislationTitleUnresolved:
      diagnostics?.legislationTitleUnresolved === true,
    legislationAmbiguous: diagnostics?.legislationAmbiguous === true,
    legislationScheduleGuidance: diagnostics?.legislationScheduleGuidance,
    hydrationAttempt:
      willPoll || outcome === 'hydration_queued'
        ? hydrationAttempt + 1
        : undefined,
    hydrationExpired:
      !willPoll && outcome === 'hydration_queued' ? true : undefined,
  }
}

export function reduceSearchErrorState(
  current: LegalSearchState,
  query: string,
  message: string,
  append: boolean,
): LegalSearchState {
  if (append) {
    return current.status === 'results'
      ? { ...current, loadingMore: false, loadMoreError: message }
      : current
  }
  return { status: 'error', query, message }
}

export function reduceSearchAppendState(
  current: LegalSearchState,
  body: LegalSearchFetchResponse,
  browse: { courtLabel: string } | undefined,
): LegalSearchState {
  return current.status === 'results'
    ? {
        ...current,
        response: mergeLegalSearchPage(current.response, body),
        browse,
        loadingMore: false,
        loadMoreError: undefined,
      }
    : current
}

export function hasSearchResultHits(body: LegalSearchFetchResponse): boolean {
  if (body.hits.length > 0) return true
  return (body.groups ?? []).some((group) => group.hits.length > 0)
}

export function applyLegalSearchResult(params: {
  readonly result: Exclude<
    LegalSearchFetchOutcome,
    { readonly status: 'aborted' }
  >
  readonly trimmedQuery: string
  readonly browse: { courtLabel: string } | undefined
  readonly append: boolean
  readonly hydrationAttempt: number
  readonly setState: Dispatch<SetStateAction<LegalSearchState>>
  readonly setSelectedResultIndex: Dispatch<SetStateAction<number>>
  readonly scheduleHydrationPoll: (nextAttempt: number) => void
  readonly onDone: () => void
}) {
  const {
    result,
    trimmedQuery,
    browse,
    append,
    hydrationAttempt,
    setState,
    setSelectedResultIndex,
    scheduleHydrationPoll,
    onDone,
  } = params

  if (result.status === 'http-error' || result.status === 'network-error') {
    const message =
      result.status === 'http-error'
        ? result.message
        : append
          ? 'More results could not be loaded.'
          : 'Search could not reach the API.'
    setState((current) =>
      reduceSearchErrorState(current, trimmedQuery, message, append),
    )
    onDone()
    return
  }

  const { body } = result
  if (append) {
    setState((current) => reduceSearchAppendState(current, body, browse))
    onDone()
    return
  }

  if (hasSearchResultHits(body)) {
    setState({
      status: 'results',
      query: trimmedQuery,
      response: body,
      browse,
    })
    setSelectedResultIndex(0)
    onDone()
    return
  }

  const outcome =
    body.outcome ?? (body.hydrationQueued ? 'hydration_queued' : 'no_match')
  const willPoll =
    outcome === 'hydration_queued' &&
    hydrationAttempt < LEGAL_SEARCH_HYDRATION_MAX_POLLS
  setState(
    buildEmptyLegalSearchState({
      query: trimmedQuery,
      body,
      browse,
      hydrationAttempt,
      willPoll,
    }),
  )
  setSelectedResultIndex(-1)
  if (willPoll) scheduleHydrationPoll(hydrationAttempt + 1)
  onDone()
}

export interface LegalSearchUrlRefs {
  readonly appliedUrlKey: MutableRefObject<string | null>
  readonly committedUrlKey: MutableRefObject<string | null>
  readonly committedUrlParams: MutableRefObject<LegalSearchUrl | null>
}

export function writeLegalSearchUrl(params: {
  readonly nextQuery: string
  readonly nextFilters: LegalSearchRequestFilters
  readonly nextType: SearchResultType
  readonly history: 'push' | 'replace'
  readonly refs: LegalSearchUrlRefs
  readonly navigate: (options: {
    to: '/search'
    search: LegalSearchUrl
    replace: boolean
  }) => Promise<void> | void
}) {
  const { nextQuery, nextFilters, nextType, history, refs, navigate } = params
  const urlParams = legalSearchUrl(nextQuery, nextFilters, nextType)
  const key = legalSearchUrlKey(urlParams)
  if (history === 'push') {
    if (refs.committedUrlKey.current === key) return
    const previousKey = refs.committedUrlKey.current
    const previousParams = refs.committedUrlParams.current
    const restoreCommittedEntry =
      previousKey !== null &&
      previousParams !== null &&
      refs.appliedUrlKey.current !== previousKey
    refs.committedUrlKey.current = key
    refs.committedUrlParams.current = urlParams
    if (restoreCommittedEntry) {
      refs.appliedUrlKey.current = previousKey
      void Promise.resolve(
        navigate({ to: '/search', search: previousParams, replace: true }),
      ).then(() => {
        refs.appliedUrlKey.current = key
        return navigate({ to: '/search', search: urlParams, replace: false })
      })
      return
    }
    refs.appliedUrlKey.current = key
    void navigate({ to: '/search', search: urlParams, replace: false })
    return
  }
  refs.appliedUrlKey.current = key
  void navigate({ to: '/search', search: urlParams, replace: true })
}

export function useLegalSearchKeyboard(params: {
  readonly rows: readonly SearchResultRow[]
  readonly selectedResultIndex: number
  readonly shortcutsOpen: boolean
  readonly stateStatus: LegalSearchState['status']
  readonly setShortcutsOpen: Dispatch<SetStateAction<boolean>>
  readonly setSelectedResultIndex: Dispatch<SetStateAction<number>>
  readonly navigate: (
    location:
      | ReturnType<typeof caseResultLocation>
      | ReturnType<typeof provisionResultLocation>,
  ) => Promise<void> | void
}) {
  const {
    rows,
    selectedResultIndex,
    shortcutsOpen,
    stateStatus,
    setShortcutsOpen,
    setSelectedResultIndex,
    navigate,
  } = params

  useEffect(() => {
    function handleSearchKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented) return

      if (event.key === 'Escape' && shortcutsOpen) {
        event.preventDefault()
        setShortcutsOpen(false)
        return
      }

      if (event.key === '?' && !isTextEntryTarget(event.target)) {
        event.preventDefault()
        setShortcutsOpen(true)
        return
      }

      if (shortcutsOpen || stateStatus !== 'results') return
      if (rows.length === 0) return

      const interactiveTarget = isInteractiveTarget(event.target)

      if (
        !interactiveTarget &&
        (event.key === 'ArrowDown' || event.key.toLowerCase() === 'j')
      ) {
        event.preventDefault()
        setSelectedResultIndex((currentIndex) =>
          Math.min(currentIndex + 1, rows.length - 1),
        )
        return
      }

      if (
        !interactiveTarget &&
        (event.key === 'ArrowUp' || event.key.toLowerCase() === 'k')
      ) {
        event.preventDefault()
        setSelectedResultIndex((currentIndex) =>
          currentIndex <= 0 ? 0 : currentIndex - 1,
        )
        return
      }

      if (
        !interactiveTarget &&
        event.key === 'Enter' &&
        selectedResultIndex >= 0
      ) {
        const selected = rows[selectedResultIndex]
        if (!selected) return

        event.preventDefault()
        if (selected.kind === 'judgment') {
          void navigate(caseResultLocation(selected.hit))
          return
        }
        if (!selected.hit.labelPath) return
        void navigate(provisionResultLocation(selected.hit))
      }
    }

    window.addEventListener('keydown', handleSearchKeyDown)
    return () => {
      window.removeEventListener('keydown', handleSearchKeyDown)
    }
  }, [
    navigate,
    rows,
    selectedResultIndex,
    setSelectedResultIndex,
    setShortcutsOpen,
    shortcutsOpen,
    stateStatus,
  ])
}
