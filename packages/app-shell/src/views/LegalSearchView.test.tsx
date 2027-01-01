import '@obiter/test-dom'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../scripts/test/vitest-compat'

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

const { LEGAL_SEARCH_DEBOUNCE_MS, LegalSearchView } =
  await import('./LegalSearchView')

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
})
