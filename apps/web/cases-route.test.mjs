import { QueryClient } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { afterEach, expect, it, spyOn } from 'bun:test'
import { Route } from './src/routes/cases/$caseId.tsx'

const caseId = 'd-52bac1df-99fe-4aab-ae51-84ac56844814'
const caseSlug = `${caseId}-steven-ellis-and-ors-v-john-benson-limited-2025-ewhc-2257-kb`
const me = {
  user: { id: 'usr_1', email: 'lex@example.com', name: 'Lex', role: null },
  organisation: null,
}
const document = {
  document: {
    id: caseId,
    title: 'Steven Ellis & Ors v John Benson Limited',
    neutralCitation: '[2025] EWHC 2257 (KB)',
    court: 'ewhc-kb',
    dateDecided: '2025-09-02',
    sourceUrl: 'https://caselaw.nationalarchives.gov.uk/ewhc/kb/2025/2257',
    paragraphs: [],
  },
}

const fetchMock = spyOn(globalThis, 'fetch')
afterEach(() => fetchMock.mockReset())

function caseRouter(initialPath) {
  let loads = 0
  const root = createRootRoute()
  const routeTree = root.addChildren([
    createRoute({
      ...Route.options,
      path: '/cases/$caseId',
      getParentRoute: () => root,
      loader: (context) => {
        loads += 1
        if (loads > 3) throw new Error('cases loader ran in a loop')
        return Route.options.loader(context)
      },
    }),
    createRoute({ path: '/case/$caseSlug', getParentRoute: () => root }),
  ])
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  fetchMock.mockImplementation(async (input) =>
    Response.json(
      new URL(String(input)).pathname === '/api/me' ? me : document,
    ),
  )
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
    context: { queryClient },
    isServer: true,
  })
  return { router, loads: () => loads, queryClient }
}

it('preloads a judgment link once and follows the redirect to the canonical case', async () => {
  const { router, loads, queryClient } = caseRouter('/')
  try {
    const matches = await router.preloadRoute({
      to: '/cases/$caseId',
      params: { caseId },
      hash: 'para-1',
    })

    expect(loads()).toBe(1)
    expect(matches?.at(-1)?.pathname).toBe(`/case/${caseSlug}`)
  } finally {
    queryClient.clear()
  }
})

it('redirects a case id link to the canonical case path and keeps the paragraph', async () => {
  const { router, queryClient } = caseRouter(`/cases/${caseId}#para-7`)
  try {
    await router.load()

    expect(router.state.redirect?.options.to).toBe('/case/$caseSlug')
    expect(router.state.redirect?.options.params).toEqual({ caseSlug })
    expect(router.state.redirect?.options.hash).toBe('para-7')
  } finally {
    queryClient.clear()
  }
})
