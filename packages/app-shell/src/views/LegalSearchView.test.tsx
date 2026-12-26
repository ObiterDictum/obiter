import '@obiter/test-dom'
import { StrictMode, act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../scripts/test/vitest-compat'
import { clearDesktopAuthToken } from '../lib/auth-token'

const routerMocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  search: {} as Record<string, unknown>,
}))

const tanstackReactRouterModuleKeys = Object.fromEntries(
  Object.keys(await import('@tanstack/react-router')).map((key) => [
    key,
    undefined,
  ]),
)
mock.module('@tanstack/react-router', () =>
  Object.assign(
    { ...tanstackReactRouterModuleKeys },
    (() => ({
      useNavigate: () => routerMocks.navigate,
      useSearch: () => routerMocks.search,
      Link: ({
        children,
        className,
        to,
        params,
        ...props
      }: {
        children: ReactNode
        className?: string
        to?: string
        params?: { _splat?: string } & Record<string, string>
        [key: string]: unknown
      }) => {
        const resolvedHref =
          typeof to === 'string'
            ? to
                .replace(/\/\$$/, `/${params?._splat ?? ''}`)
                .replace(
                  /\$([A-Za-z0-9_]+)/g,
                  (_, key: string) => params?.[key] ?? '',
                )
            : undefined
        return (
          <a className={className} href={resolvedHref} {...props}>
            {children}
          </a>
        )
      },
    }))(),
  ),
)

const {
  LEGAL_SEARCH_DEBOUNCE_MS,
  LEGAL_SEARCH_HYDRATION_MAX_POLLS,
  LEGAL_SEARCH_HYDRATION_POLL_MS,
  LegalSearchView,
} = await import('./LegalSearchView')

interface DeferredResponse {
  promise: Promise<Response>
  resolve: (response: Response) => void
}

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

function createDeferredResponse(): DeferredResponse {
  let resolve: (response: Response) => void = () => {}
  const promise = new Promise<Response>((resolvePromise) => {
    resolve = resolvePromise
  })

  return { promise, resolve }
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return {
    ok: status < 400,
    status,
    json: async () => ({ indexedCount: 0, skippedCount: 0, ...body }),
  } as Response
}

function createSearchResponse(
  hits: unknown[] = [],
  options: {
    cached?: boolean
    outcome?: string
    hydrationQueued?: boolean
    liveProviderSearched?: boolean
  } = {},
) {
  return jsonResponse({
    hits,
    cached: options.cached ?? false,
    ...(options.outcome ? { outcome: options.outcome } : {}),
    ...(options.hydrationQueued !== undefined
      ? { hydrationQueued: options.hydrationQueued }
      : {}),
    ...(options.liveProviderSearched !== undefined
      ? {
          diagnostics: {
            liveProviderSearched: options.liveProviderSearched,
          },
        }
      : {}),
  })
}

interface SearchResponseBody {
  hits: unknown[]
  cached: boolean
  indexedCount: number
  skippedCount: number
  outcome?: string
  hydrationQueued?: boolean
  diagnostics?: Record<string, unknown>
}

function createTwoResultHits() {
  return [
    {
      id: 'uksc-2024-3',
      title: 'Potanina v Potanin',
      neutralCitation: '[2024] UKSC 3',
      court: 'uksc',
      dateDecided: '2024-01-31',
      sourceUrl: 'https://caselaw.nationalarchives.gov.uk/uksc/2024/3',
      canonicalUrl: '/case/potanina-v-potanin-2024-uksc-3',
      matchReason: 'exact_neutral_citation',
      retrievalPath: 'stored_index',
      retrievalRank: 1,
      retrievalScore: 0.95,
    },
    {
      id: 'ewca-2023-1',
      title: 'Example v Respondent',
      neutralCitation: '[2023] EWCA Civ 1',
      court: 'ewca/civ',
      dateDecided: '2023-01-01',
      sourceUrl: 'https://caselaw.nationalarchives.gov.uk/ewca/civ/2023/1',
      canonicalUrl: '/case/example-v-respondent-2023-ewca-civ-1',
      matchReason: 'title_match',
      retrievalPath: 'stored_source',
      retrievalRank: 2,
      retrievalScore: 0.8,
    },
  ]
}

function renderLegalSearchView() {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)

  act(() => {
    root.render(<LegalSearchView />)
  })

  return { container, root }
}

function getSearchInput(container: HTMLElement) {
  const input = container.querySelector<HTMLInputElement>('input[name="query"]')
  if (!input) throw new Error('Search input was not rendered')
  return input
}

async function changeSearchInput(input: HTMLInputElement, value: string) {
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )?.set
    setValue?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

function findButton(container: HTMLElement, name: string) {
  const button = [...container.querySelectorAll('button')].find(
    (candidate) =>
      candidate.textContent?.includes(name) ||
      candidate.getAttribute('aria-label')?.includes(name),
  )
  if (!button) throw new Error(`Button not found: ${name}`)
  return button
}

async function clickButton(container: HTMLElement, name: string) {
  const button = findButton(container, name)

  await act(async () => {
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

async function submitSearchForm(container: HTMLElement) {
  const form = container.querySelector('form')
  if (!form) throw new Error('Search form was not rendered')

  await act(async () => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve()
  })
}

async function pressKey(key: string, target: EventTarget = window) {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
  })
}

describe('LegalSearchView debounce lifecycle', () => {
  let root: Root | null
  let container: HTMLElement | null

  function mount() {
    const rendered = renderLegalSearchView()
    root = rendered.root
    return rendered.container
  }

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    vi.useFakeTimers()
    routerMocks.navigate.mockReset()
    window.sessionStorage.clear()
    root = null
    container = null
  })

  afterEach(() => {
    if (root) {
      act(() => root?.unmount())
    }
    container?.remove()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('does not run a debounced search after the view unmounts', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), 'Potanina')

    act(() => {
      root?.unmount()
      root = null
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('keeps superseded responses from updating the search state', async () => {
    const firstSearch = createDeferredResponse()
    const secondSearch = createDeferredResponse()
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(firstSearch.promise)
      .mockReturnValueOnce(secondSearch.promise)
    vi.stubGlobal('fetch', fetchMock)
    container = mount()
    const input = getSearchInput(container)

    await changeSearchInput(input, 'Potanina')

    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)

    await changeSearchInput(input, 'Potanin')
    firstSearch.resolve(createSearchResponse())
    await flushMicrotasks()

    expect(container.textContent).not.toContain(
      'No stored legal sources matched "Potanina"',
    )

    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    secondSearch.resolve(createSearchResponse())
    await flushMicrotasks()

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(container.textContent).toContain(
      'No stored source matches "Potanin". Try fewer or different words, or search the public sources below.',
    )
  })

  it('runs a stored-only court browse when a court shortcut has no query', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      createSearchResponse(
        [
          {
            id: 'uksc-2024-3',
            title: 'Potanina v Potanin',
            neutralCitation: '[2024] UKSC 3',
            court: 'uksc',
            dateDecided: '2024-01-31',
            sourceUrl: 'https://caselaw.nationalarchives.gov.uk/uksc/2024/3',
          },
        ],
        { cached: true },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    expect(container.textContent).toContain('Search judgments')
    expect(container.textContent).toContain(
      'The National Archives (Find Case Law)',
    )
    expect(container.textContent).toContain(
      'the records ingested so far, not every published judgment',
    )
    expect(container.textContent).toContain('Example searches')
    expect(container.textContent).toContain('unfair dismissal time limit')
    expect(container.textContent).toContain('without prejudice privilege')
    expect(container.textContent).toContain('Court shortcuts')

    await clickButton(container, 'UKSC')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const request = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined
    expect(JSON.parse(String(request?.body))).toEqual({
      query: '',
      court: 'uksc',
    })
    expect(container.textContent).toContain(
      '1 recent case for UK Supreme Court',
    )
    expect(container.textContent).toContain('Potanina v Potanin')
  })

  it('loads the next judgment page without discarding earlier results', async () => {
    const [firstHit, secondHit] = createTwoResultHits()
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          hits: [firstHit],
          cached: true,
          estimatedTotalHits: 2,
          pagination: {
            page: 1,
            limit: 1,
            estimatedTotalHits: 2,
            hasMore: true,
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          hits: [secondHit],
          cached: true,
          estimatedTotalHits: 2,
          pagination: {
            page: 2,
            limit: 1,
            estimatedTotalHits: 2,
            hasMore: false,
          },
        }),
      )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), 'Potanina')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    expect(container.textContent).toContain('Potanina v Potanin')
    expect(container.textContent).not.toContain('Example v Respondent')
    expect(container.textContent).toContain('Showing 1 of about 2 judgments')

    await clickButton(container, 'Load more')
    await flushMicrotasks()

    expect(fetchMock).toHaveBeenCalledTimes(2)
    const firstRequest = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined
    const secondRequest = fetchMock.mock.calls[1]?.[1] as
      RequestInit | undefined
    expect(JSON.parse(String(firstRequest?.body))).toEqual({
      query: 'Potanina',
    })
    expect(JSON.parse(String(secondRequest?.body))).toEqual({
      query: 'Potanina',
      page: 2,
    })
    expect(container.textContent).toContain('Potanina v Potanin')
    expect(container.textContent).toContain('Example v Respondent')
    expect(container.textContent).not.toContain('Load more')
  })

  it('runs the query an example search names', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(createSearchResponse([], { cached: true }))
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await clickButton(container, 'unfair dismissal time limit')
    await flushMicrotasks()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const request = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined
    expect(JSON.parse(String(request?.body))).toEqual({
      query: 'unfair dismissal time limit',
    })
  })

  it('sends the desktop bearer token with legal search', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(createSearchResponse([], { cached: true }))
    vi.stubGlobal('fetch', fetchMock)
    Object.defineProperty(window, 'obiterDesktop', {
      configurable: true,
      value: {
        apiOrigin: 'https://app.obiter.si',
        getAuthToken: async () => 'desktop-test-token',
        clearAuthToken: async () => {},
      },
    })
    try {
      container = mount()
      await clickButton(container, 'unfair dismissal time limit')
      await flushMicrotasks()

      const [url, init] = fetchMock.mock.calls[0] ?? []
      expect(url).toBe('https://app.obiter.si/api/search/fetch')
      expect(new Headers(init?.headers).get('authorization')).toBe(
        'Bearer desktop-test-token',
      )
    } finally {
      await clearDesktopAuthToken()
      delete (window as Window & { obiterDesktop?: unknown }).obiterDesktop
    }
  })

  it('names the unheld Act instead of claiming a judgment was sought', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        hits: [],
        cached: true,
        outcome: 'recognised_not_held',
        citation: { recognised: true, status: 'not_held' },
        diagnostics: {
          liveProviderSearched: true,
          legislationNote: 'Children Act 1989 is not held.',
          legislationNotHeld: true,
        },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), 'Children Act 1989')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    expect(container.textContent).toContain('Legislation not held')
    expect(container.textContent).toContain('Children Act 1989 is not held.')
    expect(container.textContent).not.toContain('No judgment held')
  })

  it('surfaces an unresolved legislation title even when the outcome is no_match', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        hits: [],
        cached: true,
        outcome: 'no_match',
        diagnostics: {
          liveProviderSearched: true,
          legislationTitleUnresolved: true,
          legislationNote:
            'No exact legislation title match was found for "Children Act 1989".',
        },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), 'Children Act 1989')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    expect(container.textContent).toContain('No exact legislation title match')
    expect(container.textContent).toContain('Children Act 1989')
    expect(container.textContent).not.toContain('No sources found')
    expect(container.textContent).not.toContain('is not held')
  })

  it('surfaces an ambiguous legislation title instead of a generic no-match', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        hits: [],
        cached: true,
        outcome: 'legislation_ambiguous',
        diagnostics: {
          liveProviderSearched: true,
          legislationAmbiguous: true,
          legislationNote:
            '“Sample Act 2020” names more than one stored Act. Candidates: Sample Act 2020; Sample Act 2020',
        },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), 'Sample Act 2020')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    expect(container.textContent).toContain(
      'More than one stored item of legislation matches',
    )
    expect(container.textContent).toContain(
      'Choose the one you meant by its citation.',
    )
    expect(container.textContent).not.toContain('No sources found')
    expect(container.textContent).not.toContain('is not held')
  })

  it('polls a queued verdict query and keeps the verdict after the poll expires', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        hits: [],
        cached: true,
        outcome: 'hydration_queued',
        hydrationQueued: true,
        diagnostics: {
          liveProviderSearched: false,
          legislationTitleUnresolved: true,
          legislationNote:
            'No exact legislation title match was found for "Children Act 1989".',
        },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), 'Children Act 1989')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    expect(container.textContent).toContain('No exact legislation title match')

    for (
      let attempt = 0;
      attempt < LEGAL_SEARCH_HYDRATION_MAX_POLLS;
      attempt++
    ) {
      await act(async () => {
        vi.advanceTimersByTime(LEGAL_SEARCH_HYDRATION_POLL_MS)
      })
      await flushMicrotasks()
    }

    expect(fetchMock).toHaveBeenCalledTimes(
      LEGAL_SEARCH_HYDRATION_MAX_POLLS + 1,
    )
    expect(container.textContent).toContain('No exact legislation title match')
    expect(container.textContent).not.toContain('Still no match after rechecks')
  })

  function scheduleGuidanceResponse(
    options: {
      outcome?: string
      hydrationQueued?: boolean
    } = {},
  ) {
    return {
      hits: [],
      cached: false,
      indexedCount: 0,
      skippedCount: 0,
      outcome: options.outcome ?? 'legislation_schedule_underspecified',
      hydrationQueued: options.hydrationQueued ?? false,
      diagnostics: {
        liveProviderSearched: true,
        legislationNote:
          'Sch. para. 2 of Equality Act 2010 names no schedule. Name the schedule to resolve it (for example "Schedule 1 paragraph 2").',
        legislationScheduleGuidance: {
          example: 'Schedule 1 paragraph 2',
          actTitle: 'Equality Act 2010',
        },
      },
    }
  }

  it('keeps the schedule corrective while a hydration poll runs and after it expires', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue({
      ok: true,
      json: async () =>
        scheduleGuidanceResponse({
          outcome: 'hydration_queued',
          hydrationQueued: true,
        }),
    } as Response)
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(
      getSearchInput(container),
      'Sch. para. 2 Equality Act 2010',
    )
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    expect(container.textContent).toContain('Schedule 1 paragraph 2')
    expect(container.textContent).not.toContain('Still no match after rechecks')

    for (
      let attempt = 0;
      attempt < LEGAL_SEARCH_HYDRATION_MAX_POLLS;
      attempt++
    ) {
      await act(async () => {
        vi.advanceTimersByTime(LEGAL_SEARCH_HYDRATION_POLL_MS)
      })
      await flushMicrotasks()
    }

    expect(fetchMock).toHaveBeenCalledTimes(
      LEGAL_SEARCH_HYDRATION_MAX_POLLS + 1,
    )
    expect(container.textContent).toContain('Schedule 1 paragraph 2')
    expect(container.textContent).not.toContain('Still no match after rechecks')
  })

  it('takes hydrated judgment results over the schedule corrective once they arrive', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce({
        ok: true,
        json: async () =>
          scheduleGuidanceResponse({
            outcome: 'hydration_queued',
            hydrationQueued: true,
          }),
      } as Response)
      .mockResolvedValueOnce(
        createSearchResponse(createTwoResultHits(), { outcome: 'results' }),
      )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(
      getSearchInput(container),
      'Sch. para. 2 Equality Act 2010',
    )
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_HYDRATION_POLL_MS)
    })
    await flushMicrotasks()

    expect(container.textContent).toContain('Potanina v Potanin')
  })

  it('never advertises Find Case Law discovery for a stored-only miss', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        hits: [],
        cached: false,
        outcome: 'no_match',
        hydrationQueued: false,
        diagnostics: { liveProviderSearched: true },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), 'zxqwv neverseen')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    expect(container.textContent).toContain(
      'No stored source matches "zxqwv neverseen"',
    )
    expect(container.textContent).not.toContain('Find Case Law')
    const elsewhere = Array.from(
      container.querySelectorAll<HTMLAnchorElement>(
        'a[href*="nationalarchives"], a[href*="legislation.gov.uk/search"]',
      ),
    ).map((anchor) => anchor.getAttribute('href'))
    expect(elsewhere).toContain(
      'https://www.legislation.gov.uk/search?title=zxqwv%20neverseen',
    )
    expect(elsewhere).toContain(
      'https://caselaw.nationalarchives.gov.uk/search?query=zxqwv%20neverseen',
    )
  })

  it('keeps stored-only copy for a citation live never checked', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        hits: [],
        cached: true,
        outcome: 'recognised_not_held',
        citation: { recognised: true, status: 'not_held' },
        diagnostics: { liveProviderSearched: false },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), '[2023] EWCA Civ 123')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    expect(container.textContent).toContain('Citation not held')
    expect(container.textContent).toContain(
      'No stored legal source holds "[2023] EWCA Civ 123" as a judgment.',
    )
    expect(container.textContent).not.toContain('Providers were not consulted')
    expect(container.textContent).toContain(
      'Check the citation, or search by party name instead.',
    )
  })

  it('labels unsupported source types instead of no-match copy', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        hits: [],
        cached: true,
        outcome: 'unsupported_source_type',
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), 'section 6')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    expect(container.textContent).toContain(
      'This source type is not searchable yet',
    )
    expect(container.textContent).toContain(
      'Search currently covers judgments.',
    )
  })

  it('rechecks queued searches on a bound and expires plainly with retry', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        hits: [],
        cached: false,
        outcome: 'hydration_queued',
        hydrationQueued: true,
        diagnostics: { liveProviderSearched: false },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), 'zxqwv neverseen')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    expect(container.textContent).toContain('Checking legal sources')
    expect(container.textContent).toContain(
      'Rechecking public legal sources automatically',
    )
    expect(container.textContent).toContain('Retry now')
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_HYDRATION_POLL_MS)
    })
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(container.textContent).toContain('check 2 of 6')

    for (let poll = 0; poll < LEGAL_SEARCH_HYDRATION_MAX_POLLS; poll += 1) {
      await act(async () => {
        vi.advanceTimersByTime(LEGAL_SEARCH_HYDRATION_POLL_MS)
      })
      await flushMicrotasks()
    }

    expect(container.textContent).toContain('Still no match after rechecks')
    expect(container.textContent).toContain('found nothing new')
    const callsAfterExpiry = fetchMock.mock.calls.length
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_HYDRATION_POLL_MS * 3)
    })
    await flushMicrotasks()
    expect(fetchMock.mock.calls.length).toBe(callsAfterExpiry)

    await clickButton(container, 'Retry search')
    await flushMicrotasks()
    expect(fetchMock.mock.calls.length).toBe(callsAfterExpiry + 1)
  })

  it('labels empty stored-only court browse without blank-query copy', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(createSearchResponse([], { cached: true }))
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await clickButton(container, 'UKSC')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(container.textContent).toContain('No recent cases found')
    expect(container.textContent).toContain(
      'No recent stored cases found for UK Supreme Court.',
    )
    expect(container.textContent).not.toContain('matched ""')
  })

  it('runs shortcut searches with a supported court filter', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(createSearchResponse())
    vi.stubGlobal('fetch', fetchMock)
    container = mount()
    const input = getSearchInput(container)

    await clickButton(container, 'EWHC Admin')
    await changeSearchInput(input, 'Miah')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const request = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined
    expect(JSON.parse(String(request?.body))).toMatchObject({
      query: 'Miah',
      court: 'ewhc/admin',
    })
  })

  it('stores successful non-empty searches as recent idle shortcuts', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(createSearchResponse())
    vi.stubGlobal('fetch', fetchMock)
    container = mount()
    const input = getSearchInput(container)

    await changeSearchInput(input, 'Potanina')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    await changeSearchInput(input, '')

    expect(container.textContent).toContain('Potanina')
  })

  it('removes one active filter while preserving the others through stored-only browse', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        createSearchResponse(createTwoResultHits(), { cached: true }),
      )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await clickButton(container, 'UKSC')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    await changeSearchInput(getSearchInput(container), 'Potanina')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    const dateFromInput = container.querySelector<HTMLInputElement>(
      'input[name="search-date-from"]',
    )
    const dateToInput = container.querySelector<HTMLInputElement>(
      'input[name="search-date-to"]',
    )
    if (!dateFromInput || !dateToInput)
      throw new Error('Date filters were not rendered')

    await changeSearchInput(dateFromInput, '01/01/2024')
    await changeSearchInput(dateToInput, '31/12/2024')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    expect(container.textContent).toContain('Supreme Court')
    expect(container.textContent).toContain('From 01/01/2024')
    expect(container.textContent).toContain('To 31/12/2024')

    await clickButton(container, 'Remove from 01/01/2024 filter')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    const request = fetchMock.mock.calls.at(-1)?.[1] as RequestInit | undefined
    expect(JSON.parse(String(request?.body))).toEqual({
      query: 'Potanina',
      court: 'uksc',
      dateTo: '2024-12-31',
    })
    expect(container.textContent).toContain('Supreme Court')
    expect(container.textContent).not.toContain('From 01/01/2024')
    expect(container.textContent).toContain('To 31/12/2024')
  })
  it('selects search results with keyboard navigation', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        createSearchResponse(createTwoResultHits(), { cached: true }),
      )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), 'Potanina')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    const host = container
    const resultRows = () => [
      ...host.querySelectorAll<HTMLElement>('[data-result-index]'),
    ]
    expect(resultRows()[0]?.getAttribute('aria-current')).toBe('true')
    expect(resultRows()[1]?.getAttribute('aria-current')).toBeNull()

    await pressKey('ArrowDown')

    expect(resultRows()[0]?.getAttribute('aria-current')).toBeNull()
    expect(resultRows()[1]?.getAttribute('aria-current')).toBe('true')

    await pressKey('ArrowUp')

    expect(resultRows()[0]?.getAttribute('aria-current')).toBe('true')
    expect(resultRows()[1]?.getAttribute('aria-current')).toBeNull()
  })

  it('leaves navigation keys to the search input', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        createSearchResponse(createTwoResultHits(), { cached: true }),
      )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()
    const input = getSearchInput(container)

    await changeSearchInput(input, 'Potanina')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()
    const navigationsAfterSearch = routerMocks.navigate.mock.calls.length
    for (const key of ['j', 'k', 'ArrowDown', 'ArrowUp', 'Enter']) {
      await pressKey(key, input)
      const resultRows = [
        ...container.querySelectorAll<HTMLElement>('[data-result-index]'),
      ]
      expect(resultRows[0]?.getAttribute('aria-current')).toBe('true')
      expect(resultRows[1]?.getAttribute('aria-current')).toBeNull()
      expect(routerMocks.navigate.mock.calls.length).toBe(
        navigationsAfterSearch,
      )
    }
  })

  it('uses canonical case URLs for result links and keyboard opening', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        createSearchResponse(createTwoResultHits(), { cached: true }),
      )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), 'Potanina')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    const firstResultLink =
      container.querySelector<HTMLAnchorElement>('a[href^="/case/"]')
    expect(firstResultLink?.getAttribute('href')).toBe(
      '/case/potanina-v-potanin-2024-uksc-3',
    )
    expect(container.textContent).toContain('Potanina v Potanin')

    await pressKey('Enter')

    expect(routerMocks.navigate).toHaveBeenCalledWith({
      to: '/case/$caseSlug',
      params: { caseSlug: 'potanina-v-potanin-2024-uksc-3' },
    })
  })

  it('filters the served answer by the type facet without another request', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        hits: createTwoResultHits(),
        groups: [
          {
            key: 'legislation',
            label: 'Legislation',
            hits: [
              {
                id: 'ukpga/2010/15/section/13',
                resultGroup: 'legislation',
                legislationStatus: 'current',
                title: 'Equality Act 2010',
                year: 2010,
                provisionLabel: 's. 13',
                labelPath: 'section/13',
                documentIdentity: 'ukpga/2010/15',
                extent: 'E+W+S',
                canonicalUrl: '/ln/ukpga/2010/15/section/13',
                officialUrl:
                  'https://www.legislation.gov.uk/ukpga/2010/15/section/13',
                sourceUrl: 'https://www.legislation.gov.uk/ukpga/2010/15',
                text: 'Direct discrimination applies here.',
              },
            ],
          },
        ],
        cached: true,
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const host = mount()
    container = host

    await changeSearchInput(getSearchInput(host), 'discrimination')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    const rows = () => [
      ...host.querySelectorAll<HTMLElement>('[data-result-index]'),
    ]
    expect(rows()).toHaveLength(3)

    const legislationType = host.querySelector<HTMLInputElement>(
      'input[name="search-type"][value="legislation"]',
    )
    if (!legislationType) throw new Error('Type facet was not rendered')
    await act(async () => {
      legislationType.click()
    })

    expect(rows()).toHaveLength(1)
    expect(host.textContent).toContain('s. 13 · Equality Act 2010')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('offers a Filters toggle that reveals the facets on a pane too narrow for the facet column', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(createSearchResponse(createTwoResultHits())),
    )
    const host = mount()
    container = host

    await changeSearchInput(getSearchInput(host), 'Potanina')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    const toggle = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === 'Filters',
    )
    if (!toggle) throw new Error('Filters toggle was not rendered')
    const facets = document.getElementById(
      toggle.getAttribute('aria-controls') ?? '',
    )
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(facets?.querySelector('aside[aria-label="Filters"]')).toBeTruthy()
    expect(facets?.classList.contains('hidden')).toBe(true)

    await act(async () => {
      toggle.click()
    })

    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(facets?.classList.contains('hidden')).toBe(false)
  })

  it('names the wait on rate-limited search instead of a generic failure', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        {
          error: {
            code: 'hydration_budget_exceeded',
            message: 'Search hydration budget exceeded. Try again later.',
            requestId: 'req_test',
          },
        },
        429,
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), 'Potanina')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    expect(container.textContent).toContain('Search could not complete')
    expect(container.textContent).toContain(
      'Search is busy. Try again shortly.',
    )
    expect(container.textContent).not.toContain(
      'Search could not complete the request.',
    )
  })

  it('names the search index when it is down instead of blaming the provider', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        {
          error: {
            code: 'search_unavailable',
            message:
              'Legal search is temporarily unavailable because the search index cannot be reached. Try again later.',
            requestId: 'req_test',
          },
        },
        503,
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), 'Potanina')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    expect(container.textContent).toContain(
      'Legal search is temporarily unavailable because the search index cannot be reached. Try again later.',
    )
    expect(container.textContent).not.toContain('Find Case Law')
  })

  it('names the legal-source store when a document-store 503 is reported', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        {
          error: {
            code: 'storage_unavailable',
            message: 'Legal source storage is unavailable.',
            requestId: 'req_test',
          },
        },
        503,
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), 'Potanina')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    expect(container.textContent).toContain(
      'Legal search is temporarily unavailable because the legal-source store cannot be reached. Try again later.',
    )
    expect(container.textContent).not.toContain('Find Case Law')
  })

  it('reports an incomplete search as an outage, never as a confident negative', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        {
          error: {
            code: 'search_incomplete',
            message:
              'Legal search could not be completed because part of the search failed. Try again later.',
            requestId: 'req_test',
          },
        },
        503,
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), 'Human Rights Act 1998')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    expect(container.textContent).toContain(
      'Legal search could not be completed because part of the search failed. Try again later.',
    )
    expect(container.textContent).not.toContain('No stored legal source holds')
    expect(container.textContent).not.toContain('No stored legislation matches')
  })

  it('reports an unrecognised 503 as a generic outage, not a provider failure', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        {
          error: {
            code: 'upstream_proxy_unavailable',
            message: 'Gateway unavailable.',
            requestId: 'req_test',
          },
        },
        503,
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), 'Potanina')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    expect(container.textContent).toContain(
      'Legal search is temporarily unavailable. Try again later.',
    )
    expect(container.textContent).not.toContain('Find Case Law')
  })

  it('handles a 503 with no JSON body honestly', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => {
        throw new SyntaxError('Unexpected end of JSON input')
      },
    } as unknown as Response)
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), 'Potanina')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    expect(container.textContent).toContain(
      'Legal search is temporarily unavailable. Try again later.',
    )
    expect(container.textContent).not.toContain('Find Case Law')
  })

  it('opens and closes the keyboard shortcuts overlay', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await pressKey('?')

    expect(container.textContent).toContain('Keyboard Shortcuts')
    expect(container.textContent).toContain('ArrowDown / j')
    expect(document.activeElement).toBe(
      container.querySelector('[tabindex="-1"]'),
    )

    await pressKey('Escape')

    expect(container.textContent).not.toContain('Keyboard Shortcuts')
  })
})

describe('LegalSearchView interactive targets and query resync', () => {
  let root: Root | null
  let container: HTMLElement | null

  function mount() {
    const rendered = renderLegalSearchView()
    root = rendered.root
    return rendered.container
  }

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    vi.useFakeTimers()
    routerMocks.navigate.mockReset()
    window.sessionStorage.clear()
    root = null
    container = null
  })

  afterEach(() => {
    if (root) {
      act(() => root?.unmount())
    }
    container?.remove()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  const underspecifiedQuery = 'Sch. para. 2 Equality Act 2010'
  const correctedQuery = 'Schedule 1 paragraph 2 Equality Act 2010'

  function scheduleGuidanceDiagnostics() {
    return {
      liveProviderSearched: true,
      legislationNote:
        'Sch. para. 2 of Equality Act 2010 names no schedule. Name the schedule to resolve it (for example "Schedule 1 paragraph 2").',
      legislationScheduleGuidance: {
        example: 'Schedule 1 paragraph 2',
        actTitle: 'Equality Act 2010',
      },
    }
  }

  function resultsWithScheduleGuidance(): SearchResponseBody {
    return {
      hits: [createTwoResultHits()[0]],
      cached: true,
      indexedCount: 0,
      skippedCount: 0,
      outcome: 'results',
      diagnostics: scheduleGuidanceDiagnostics(),
    }
  }

  function emptyWithScheduleGuidance(): SearchResponseBody {
    return {
      hits: [],
      cached: false,
      indexedCount: 0,
      skippedCount: 0,
      outcome: 'legislation_schedule_underspecified',
      hydrationQueued: false,
      diagnostics: scheduleGuidanceDiagnostics(),
    }
  }

  async function renderWithResponse(
    response: SearchResponseBody,
    query = underspecifiedQuery,
  ) {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue({
      ok: true,
      json: async () => response,
    } as Response)
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), query)
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    return { fetchMock, container, root }
  }

  it('leaves Enter on the focused schedule resubmit button to the button', async () => {
    const { fetchMock, container: host } = await renderWithResponse(
      resultsWithScheduleGuidance(),
    )

    const button = findButton(host, 'Use this citation')
    await act(async () => {
      button.focus()
    })
    const requestsBeforeEnter = fetchMock.mock.calls.length
    const navigationsBeforeEnter = routerMocks.navigate.mock.calls.length

    const enter = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    })
    await act(async () => {
      button.dispatchEvent(enter)
    })

    expect(enter.defaultPrevented).toBe(false)
    expect(routerMocks.navigate.mock.calls.length).toBe(navigationsBeforeEnter)
    expect(fetchMock.mock.calls.length).toBe(requestsBeforeEnter)

    await act(async () => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await flushMicrotasks()
    expect(fetchMock.mock.calls.length).toBe(requestsBeforeEnter + 1)
  })

  it('leaves Space on the focused schedule resubmit button to the button', async () => {
    const { fetchMock, container: host } = await renderWithResponse(
      resultsWithScheduleGuidance(),
    )

    const button = findButton(host, 'Use this citation')
    await act(async () => {
      button.focus()
    })
    const requestsBeforeSpace = fetchMock.mock.calls.length
    const navigationsBeforeSpace = routerMocks.navigate.mock.calls.length

    const space = new KeyboardEvent('keydown', {
      key: ' ',
      bubbles: true,
      cancelable: true,
    })
    await act(async () => {
      button.dispatchEvent(space)
    })

    expect(space.defaultPrevented).toBe(false)
    expect(routerMocks.navigate.mock.calls.length).toBe(navigationsBeforeSpace)
    expect(fetchMock.mock.calls.length).toBe(requestsBeforeSpace)

    await act(async () => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await flushMicrotasks()
    expect(fetchMock.mock.calls.length).toBe(requestsBeforeSpace + 1)
  })

  it('ignores Enter from a descendant of an interactive result link', async () => {
    const { container: host } = await renderWithResponse(
      {
        hits: createTwoResultHits(),
        cached: true,
        indexedCount: 0,
        skippedCount: 0,
      },
      'Potanina',
    )

    const resultLink =
      host.querySelector<HTMLAnchorElement>('a[href^="/case/"]')
    expect(resultLink).toBeTruthy()
    const navigationsBeforeEnter = routerMocks.navigate.mock.calls.length

    const enter = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    })
    await act(async () => {
      resultLink?.dispatchEvent(enter)
    })

    expect(enter.defaultPrevented).toBe(false)
    expect(routerMocks.navigate.mock.calls.length).toBe(navigationsBeforeEnter)
  })

  it('syncs the visible query when the results corrective resubmits', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => resultsWithScheduleGuidance(),
      } as Response)
      .mockResolvedValueOnce(createSearchResponse([], { outcome: 'no_match' }))
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), underspecifiedQuery)
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    await clickButton(container, 'Use this citation')
    await flushMicrotasks()

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(getSearchInput(container).value).toBe(correctedQuery)
    const resubmit = fetchMock.mock.calls[1]?.[1] as RequestInit | undefined
    expect(JSON.parse(String(resubmit?.body))).toMatchObject({
      query: correctedQuery,
    })

    await submitSearchForm(container)
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(3)
    const repeat = fetchMock.mock.calls[2]?.[1] as RequestInit | undefined
    expect(JSON.parse(String(repeat?.body))).toMatchObject({
      query: correctedQuery,
    })
  })

  it('syncs the visible query when the empty-state corrective resubmits', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => emptyWithScheduleGuidance(),
      } as Response)
      .mockResolvedValueOnce(createSearchResponse([], { outcome: 'no_match' }))
    vi.stubGlobal('fetch', fetchMock)
    container = mount()

    await changeSearchInput(getSearchInput(container), underspecifiedQuery)
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    await clickButton(container, 'Use this citation')
    await flushMicrotasks()

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(getSearchInput(container).value).toBe(correctedQuery)
    const resubmit = fetchMock.mock.calls[1]?.[1] as RequestInit | undefined
    expect(JSON.parse(String(resubmit?.body))).toMatchObject({
      query: correctedQuery,
    })
  })
})

describe('LegalSearchView search parameter', () => {
  let root: Root | null
  let container: HTMLElement | null

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    vi.useFakeTimers()
    routerMocks.navigate.mockReset()
    routerMocks.search = {}
    window.sessionStorage.clear()
    root = null
    container = null
  })

  afterEach(() => {
    if (root) {
      act(() => root?.unmount())
    }
    container?.remove()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('runs the search named by the q parameter on load', async () => {
    routerMocks.search = { q: 'unfair dismissal' }
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(createSearchResponse(createTwoResultHits()))
    vi.stubGlobal('fetch', fetchMock)

    const rendered = renderLegalSearchView()
    root = rendered.root
    container = rendered.container
    await flushMicrotasks()

    expect(getSearchInput(rendered.container).value).toBe('unfair dismissal')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const request = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined
    expect(JSON.parse(String(request?.body))).toMatchObject({
      query: 'unfair dismissal',
    })
  })

  it('still shows the results of the q parameter search when effects are mounted twice', async () => {
    routerMocks.search = { q: 'unfair dismissal' }
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(createSearchResponse(createTwoResultHits())),
    )
    container = document.createElement('div')
    document.body.append(container)
    const strictRoot = createRoot(container)
    root = strictRoot
    act(() => {
      strictRoot.render(
        <StrictMode>
          <LegalSearchView />
        </StrictMode>,
      )
    })
    await flushMicrotasks()

    expect(container.querySelectorAll('[data-result-index]')).toHaveLength(2)
    expect(container.textContent).not.toContain('Searching')
  })

  it('leaves the search idle without a q parameter', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', fetchMock)

    const rendered = renderLegalSearchView()
    root = rendered.root
    container = rendered.container
    await flushMicrotasks()

    expect(getSearchInput(rendered.container).value).toBe('')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('LegalSearchView URL state', () => {
  let root: Root | null
  let container: HTMLElement | null

  function mount() {
    const rendered = renderLegalSearchView()
    root = rendered.root
    return rendered.container
  }

  function responseWithBothTypes() {
    return jsonResponse({
      hits: createTwoResultHits(),
      groups: [
        {
          key: 'legislation',
          label: 'Legislation',
          hits: [
            {
              id: 'ukpga/2010/15/section/13',
              resultGroup: 'legislation',
              legislationStatus: 'current',
              title: 'Equality Act 2010',
              year: 2010,
              provisionLabel: 's. 13',
              labelPath: 'section/13',
              documentIdentity: 'ukpga/2010/15',
              extent: 'E+W+S',
              canonicalUrl: '/ln/ukpga/2010/15/section/13',
              officialUrl:
                'https://www.legislation.gov.uk/ukpga/2010/15/section/13',
              sourceUrl: 'https://www.legislation.gov.uk/ukpga/2010/15',
              text: 'Direct discrimination applies here.',
            },
          ],
        },
      ],
      cached: true,
    })
  }

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    vi.useFakeTimers()
    routerMocks.navigate.mockReset()
    routerMocks.search = {}
    window.sessionStorage.clear()
    root = null
    container = null
  })

  afterEach(() => {
    if (root) {
      act(() => root?.unmount())
    }
    container?.remove()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('initialises the query, filters and tab from the URL and searches with them', async () => {
    routerMocks.search = {
      q: 'discrimination',
      court: 'ewhc/ch',
      from: '2020-01-02',
      to: '2020-12-31',
      type: 'legislation',
    }
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(responseWithBothTypes())
    vi.stubGlobal('fetch', fetchMock)
    container = mount()
    await flushMicrotasks()

    expect(getSearchInput(container).value).toBe('discrimination')
    const request = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined
    expect(JSON.parse(String(request?.body))).toMatchObject({
      query: 'discrimination',
      court: 'ewhc/ch',
      dateFrom: '2020-01-02',
      dateTo: '2020-12-31',
    })
    const rows = [
      ...container.querySelectorAll<HTMLElement>('[data-result-index]'),
    ]
    expect(rows).toHaveLength(1)
    expect(container.textContent).toContain('s. 13 · Equality Act 2010')
  })

  function searchWriteModes() {
    return routerMocks.navigate.mock.calls.map(
      (call) => (call[0] as { replace?: boolean }).replace,
    )
  }

  it('writes the query to the URL as it is typed', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          createSearchResponse(createTwoResultHits(), { cached: true }),
        ),
    )
    container = mount()

    await changeSearchInput(getSearchInput(container), 'Potanina')

    expect(routerMocks.navigate).toHaveBeenCalledWith({
      to: '/search',
      search: { q: 'Potanina' },
      replace: true,
    })
  })

  it('replaces while typing and pushes once when the settled query searches', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          createSearchResponse(createTwoResultHits(), { cached: true }),
        ),
    )
    container = mount()
    const input = getSearchInput(container)

    await changeSearchInput(input, 'Pot')
    await changeSearchInput(input, 'Potanina')
    expect(searchWriteModes()).toEqual([true, true])

    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })

    expect(routerMocks.navigate).toHaveBeenLastCalledWith({
      to: '/search',
      search: { q: 'Potanina' },
      replace: false,
    })
    expect(searchWriteModes()).toEqual([true, true, true, false])
    expect(routerMocks.navigate).toHaveBeenNthCalledWith(3, {
      to: '/search',
      search: {},
      replace: true,
    })
  })

  it('restores the previous committed entry before pushing the next settled query', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          createSearchResponse(createTwoResultHits(), { cached: true }),
        ),
    )
    container = mount()
    const input = getSearchInput(container)

    await changeSearchInput(input, 'Potanina')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await changeSearchInput(input, 'without prejudice')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })

    const callCount = routerMocks.navigate.mock.calls.length
    expect(routerMocks.navigate).toHaveBeenNthCalledWith(callCount - 1, {
      to: '/search',
      search: { q: 'Potanina' },
      replace: true,
    })
    expect(routerMocks.navigate).toHaveBeenLastCalledWith({
      to: '/search',
      search: { q: 'without prejudice' },
      replace: false,
    })
  })

  it('pushes a submitted search once and not again when its state is unchanged', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          createSearchResponse(createTwoResultHits(), { cached: true }),
        ),
    )
    container = mount()

    await changeSearchInput(getSearchInput(container), 'Potanina')
    await submitSearchForm(container)
    expect(searchWriteModes()).toEqual([true, true, false])

    await submitSearchForm(container)

    expect(searchWriteModes()).toEqual([true, true, false])
  })

  it('pushes the tab and filters to the URL', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(responseWithBothTypes()),
    )
    container = mount()
    await changeSearchInput(getSearchInput(container), 'discrimination')
    await act(async () => {
      vi.advanceTimersByTime(LEGAL_SEARCH_DEBOUNCE_MS)
    })
    await flushMicrotasks()

    const legislation = container.querySelector<HTMLInputElement>(
      'input[name="search-type"][value="legislation"]',
    )
    if (!legislation) throw new Error('Type facet was not rendered')
    await act(async () => {
      legislation.click()
    })

    expect(routerMocks.navigate).toHaveBeenLastCalledWith({
      to: '/search',
      search: { q: 'discrimination', type: 'legislation' },
      replace: false,
    })

    const uksc = container.querySelector<HTMLInputElement>(
      'input[name="search-court"][value="uksc"]',
    )
    if (!uksc) throw new Error('Court facet was not rendered')
    await act(async () => {
      uksc.click()
    })

    expect(routerMocks.navigate).toHaveBeenLastCalledWith({
      to: '/search',
      search: { q: 'discrimination', court: 'uksc', type: 'legislation' },
      replace: false,
    })
  })

  it('applies URL parameters changed by back or forward', async () => {
    routerMocks.search = { q: 'first appeal' }
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        createSearchResponse(createTwoResultHits(), { cached: true }),
      )
    vi.stubGlobal('fetch', fetchMock)
    container = mount()
    await flushMicrotasks()
    expect(getSearchInput(container).value).toBe('first appeal')

    routerMocks.search = { q: 'second appeal', court: 'uksc' }
    await act(async () => {
      root?.render(<LegalSearchView />)
    })
    await flushMicrotasks()

    expect(getSearchInput(container).value).toBe('second appeal')
    const lastRequest = fetchMock.mock.calls.at(-1)?.[1] as
      RequestInit | undefined
    expect(JSON.parse(String(lastRequest?.body))).toMatchObject({
      query: 'second appeal',
      court: 'uksc',
    })
  })
})
