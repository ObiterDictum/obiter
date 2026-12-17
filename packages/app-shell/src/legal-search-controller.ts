import { useNavigate, useSearch } from '@tanstack/react-router'
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { rememberFirstRunSearched } from './first-run-checklist'
import {
  getCourtLabel,
  getLegislationScheduleResubmitQuery,
  type LegalSearchRequestFilters,
  type LegalSearchState,
} from './components/search'
import {
  filterSearchResultRows,
  searchResultRows,
  type SearchResultType,
} from './components/search/searchResultRows'
import {
  applyLegalSearchResult,
  fetchLegalSearchPage,
  useLegalSearchKeyboard,
  writeLegalSearchUrl,
} from './legal-search-helpers'
import {
  clearRecentLegalSearches,
  getRecentLegalSearches,
  writeRecentLegalSearch,
} from './legal-search-recents'
import {
  LEGAL_SEARCH_DEBOUNCE_MS,
  LEGAL_SEARCH_HYDRATION_POLL_MS,
  getLegalSearchStateAfterInputChange,
  shouldRunLegalSearch,
  shouldRunLegalSearchRequest,
} from './legal-search-state'
import {
  legalSearchUrlFilters,
  legalSearchUrlKey,
  legalSearchUrlType,
  validateLegalSearchSearch,
  type LegalSearchUrl,
} from './legal-search-url'

export function useLegalSearch() {
  const navigate = useNavigate()
  // SAFETY: useSearch with strict:false returns an untyped record, and validateLegalSearchSearch narrows each parameter.
  const urlParams = validateLegalSearchSearch(
    useSearch({ strict: false }) as Record<string, unknown>,
  )
  const urlKey = legalSearchUrlKey(urlParams)
  const [query, setQuery] = useState(urlParams.q ?? '')
  const [court, setCourt] = useState(urlParams.court ?? '')
  const [dateFrom, setDateFrom] = useState(urlParams.from ?? '')
  const [dateTo, setDateTo] = useState(urlParams.to ?? '')
  const [recentSearches, setRecentSearches] = useState(() =>
    typeof window === 'undefined'
      ? []
      : getRecentLegalSearches(window.sessionStorage),
  )
  const [typeFilter, setTypeFilter] = useState<SearchResultType>(
    legalSearchUrlType(urlParams),
  )
  const typeFilterRef = useRef(typeFilter)

  function updateTypeFilter(nextType: SearchResultType) {
    typeFilterRef.current = nextType
    setTypeFilter(nextType)
  }

  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [selectedResultIndex, setSelectedResultIndex] = useState(-1)
  const [state, setState] = useState<LegalSearchState>({ status: 'idle' })
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const searchRequestId = useRef(0)
  const autoSearchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const abortController = useRef<AbortController | null>(null)
  const appliedUrlKey = useRef<string | null>(null)
  const committedUrlKey = useRef<string | null>(null)
  const committedUrlParams = useRef<LegalSearchUrl | null>(null)

  function clearAutoSearchTimer() {
    if (autoSearchTimer.current) {
      clearTimeout(autoSearchTimer.current)
      autoSearchTimer.current = null
    }
  }

  function cancelInFlightSearch() {
    abortController.current?.abort()
    abortController.current = null
  }

  function resetSearchToIdle() {
    clearAutoSearchTimer()
    cancelInFlightSearch()
    searchRequestId.current += 1
    setState({ status: 'idle' })
    setSelectedResultIndex(-1)
    setPreviewOpen(false)
  }

  function supersedeActiveSearch() {
    cancelInFlightSearch()
    searchRequestId.current += 1
  }

  function keepSearchInputFocused() {
    searchInputRef.current?.focus()
  }

  const filters = { court, dateFrom, dateTo }
  const rows =
    state.status === 'results'
      ? filterSearchResultRows(searchResultRows(state.response), typeFilter)
      : []
  const selectedRow = rows[selectedResultIndex]

  useLegalSearchKeyboard({
    rows,
    selectedResultIndex,
    shortcutsOpen,
    stateStatus: state.status,
    setShortcutsOpen,
    setSelectedResultIndex,
    navigate,
  })

  const applyUrlParams = useEffectEvent((key: string) => {
    if (appliedUrlKey.current === key) return
    appliedUrlKey.current = key
    committedUrlKey.current = key
    committedUrlParams.current = urlParams
    const nextFilters = legalSearchUrlFilters(urlParams)
    setQuery(urlParams.q ?? '')
    setCourt(nextFilters.court)
    setDateFrom(nextFilters.dateFrom)
    setDateTo(nextFilters.dateTo)
    updateTypeFilter(legalSearchUrlType(urlParams))
    setSelectedResultIndex(-1)
    setPreviewOpen(false)
    if (shouldRunLegalSearchRequest(urlParams.q ?? '', nextFilters)) {
      void runSearch(urlParams.q ?? '', nextFilters)
      return
    }
    resetSearchToIdle()
  })

  useEffect(() => {
    applyUrlParams(urlKey)
  }, [urlKey])

  useEffect(() => {
    return () => {
      clearAutoSearchTimer()
      cancelInFlightSearch()
      searchRequestId.current += 1
      appliedUrlKey.current = null
      committedUrlKey.current = null
      committedUrlParams.current = null
    }
  }, [])

  async function runSearch(
    searchQuery = query,
    searchFilters: LegalSearchRequestFilters = filters,
    options: {
      clearDebounce?: boolean
      hydrationAttempt?: number
      append?: boolean
      page?: number
    } = {},
  ) {
    if (options.clearDebounce ?? true) clearAutoSearchTimer()

    const trimmedQuery = searchQuery.trim()
    const storedOnlyBrowse =
      !trimmedQuery && Boolean(searchFilters.court.trim())
    const browse = storedOnlyBrowse
      ? { courtLabel: getCourtLabel(searchFilters.court) }
      : undefined
    if (!trimmedQuery && !storedOnlyBrowse) {
      resetSearchToIdle()
      return
    }
    if (trimmedQuery && typeof window !== 'undefined') {
      setRecentSearches(
        writeRecentLegalSearch(window.sessionStorage, trimmedQuery),
      )
      rememberFirstRunSearched(window.localStorage)
    }

    const requestId = searchRequestId.current + 1
    searchRequestId.current = requestId
    cancelInFlightSearch()
    const requestAbortController = new AbortController()
    abortController.current = requestAbortController
    if (options.append) {
      setState((current) =>
        current.status === 'results'
          ? { ...current, loadingMore: true, loadMoreError: undefined }
          : current,
      )
    } else {
      setState({ status: 'loading', query: trimmedQuery })
      setSelectedResultIndex(-1)
      setPreviewOpen(false)
    }

    const result = await fetchLegalSearchPage(
      trimmedQuery,
      searchFilters,
      requestAbortController.signal,
      options.page,
    )
    if (searchRequestId.current !== requestId) return
    if (result.status === 'aborted') return
    if (abortController.current === requestAbortController) {
      abortController.current = null
    }

    applyLegalSearchResult({
      result,
      trimmedQuery,
      browse,
      append: Boolean(options.append),
      hydrationAttempt: options.hydrationAttempt ?? 0,
      setState,
      setSelectedResultIndex,
      scheduleHydrationPoll: (nextAttempt) => {
        clearAutoSearchTimer()
        autoSearchTimer.current = setTimeout(() => {
          autoSearchTimer.current = null
          void runSearch(trimmedQuery, searchFilters, {
            clearDebounce: false,
            hydrationAttempt: nextAttempt,
          })
        }, LEGAL_SEARCH_HYDRATION_POLL_MS)
      },
      onDone: keepSearchInputFocused,
    })
  }

  function loadMoreResults() {
    if (state.status !== 'results' || state.loadingMore) return
    const pagination = state.response.pagination
    if (!pagination?.hasMore) return
    void runSearch(state.query, filters, {
      clearDebounce: false,
      append: true,
      page: pagination.page + 1,
    })
  }

  function writeSearchUrl(
    nextQuery: string,
    nextFilters: LegalSearchRequestFilters,
    nextType: SearchResultType,
    history: 'push' | 'replace' = 'replace',
  ) {
    writeLegalSearchUrl({
      nextQuery,
      nextFilters,
      nextType,
      history,
      refs: { appliedUrlKey, committedUrlKey, committedUrlParams },
      navigate,
    })
  }

  function scheduleAutoSearch(
    searchQuery: string,
    searchFilters: LegalSearchRequestFilters = filters,
  ) {
    clearAutoSearchTimer()
    if (!shouldRunLegalSearchRequest(searchQuery, searchFilters)) {
      resetSearchToIdle()
      return
    }

    supersedeActiveSearch()
    autoSearchTimer.current = setTimeout(() => {
      autoSearchTimer.current = null
      writeSearchUrl(searchQuery, searchFilters, typeFilterRef.current, 'push')
      void runSearch(searchQuery, searchFilters, { clearDebounce: false })
    }, LEGAL_SEARCH_DEBOUNCE_MS)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    writeSearchUrl(query, filters, typeFilter, 'push')
    await runSearch()
  }

  function applyFilters(
    nextFilters: LegalSearchRequestFilters,
    nextType: SearchResultType = typeFilter,
  ) {
    setCourt(nextFilters.court)
    setDateFrom(nextFilters.dateFrom)
    setDateTo(nextFilters.dateTo)
    updateTypeFilter(nextType)
    setSelectedResultIndex(-1)
    setPreviewOpen(false)
    writeSearchUrl(query, nextFilters, nextType, 'push')
    scheduleAutoSearch(query, nextFilters)
  }

  function removeFilter(filter: 'court' | 'dateFrom' | 'dateTo') {
    applyFilters({
      court: filter === 'court' ? '' : court,
      dateFrom: filter === 'dateFrom' ? '' : dateFrom,
      dateTo: filter === 'dateTo' ? '' : dateTo,
    })
  }

  function clearFilters() {
    applyFilters({ court: '', dateFrom: '', dateTo: '' }, 'all')
  }

  function setResultType(nextType: SearchResultType) {
    updateTypeFilter(nextType)
    setSelectedResultIndex(0)
    writeSearchUrl(query, filters, nextType, 'push')
  }

  function clearTypeFilter() {
    updateTypeFilter('all')
    setSelectedResultIndex(0)
    writeSearchUrl(query, filters, 'all', 'push')
  }

  function handleQueryChange(nextQuery: string) {
    setQuery(nextQuery)
    setState(getLegalSearchStateAfterInputChange())
    setSelectedResultIndex(-1)
    setPreviewOpen(false)
    writeSearchUrl(nextQuery, filters, typeFilter)
    scheduleAutoSearch(nextQuery)
  }

  function clearQuery() {
    setQuery('')
    resetSearchToIdle()
    writeSearchUrl('', filters, typeFilter)
    keepSearchInputFocused()
  }

  function handleRecentSearch(searchQuery: string) {
    setQuery(searchQuery)
    writeSearchUrl(searchQuery, filters, typeFilter, 'push')
    void runSearch(searchQuery)
  }

  function clearRecents() {
    if (typeof window !== 'undefined') {
      clearRecentLegalSearches(window.sessionStorage)
    }
    setRecentSearches([])
  }

  function resubmitQuery(nextQuery: string) {
    setQuery(nextQuery)
    writeSearchUrl(nextQuery, filters, typeFilter, 'push')
    void runSearch(nextQuery)
  }

  function handleCourtShortcut(nextCourt: string) {
    setQuery(query)
    applyFilters({ court: nextCourt, dateFrom, dateTo })
  }

  const courtLabel = getCourtLabel(court)
  const scheduleResubmitQuery =
    state.status === 'empty' && state.legislationScheduleGuidance
      ? getLegislationScheduleResubmitQuery(state.legislationScheduleGuidance)
      : null
  const shouldShowIdleState =
    state.status === 'idle' && !shouldRunLegalSearch(query)

  return {
    query,
    state,
    recentSearches,
    court,
    dateFrom,
    dateTo,
    typeFilter,
    shortcutsOpen,
    previewOpen,
    selectedResultIndex,
    selectedRow,
    rows,
    filters,
    searchInputRef,
    courtLabel,
    scheduleResubmitQuery,
    shouldShowIdleState,
    runSearch,
    loadMoreResults,
    handleSubmit,
    handleQueryChange,
    clearQuery,
    handleRecentSearch,
    clearRecents,
    handleCourtShortcut,
    applyFilters,
    removeFilter,
    clearFilters,
    clearTypeFilter,
    resubmitQuery,
    setSelectedResultIndex,
    setPreviewOpen,
    setShortcutsOpen,
    setResultType,
  }
}
