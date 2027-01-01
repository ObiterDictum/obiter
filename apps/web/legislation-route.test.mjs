import { QueryClient } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { afterEach, expect, it, spyOn } from 'bun:test'
import { Route } from './src/routes/ln/$.tsx'

const path = '/ln/ukpga/2010/15#section-1'
const root = createRootRoute()
const routeTree = root.addChildren([
  createRoute({ ...Route.options, path: '/ln/$', getParentRoute: () => root }),
])
const me = {
  user: { id: 'usr_1', email: 'lex@example.com', name: 'Lex', role: null },
  organisation: null,
}

const fetchMock = spyOn(globalThis, 'fetch')
afterEach(() => fetchMock.mockReset())

async function loadLegislation(requestPath = path) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [requestPath] }),
    context: { queryClient },
    isServer: true,
  })
  try {
    await router.load()
    return router.state
  } finally {
    queryClient.clear()
  }
}

it('redirects signed-out readers before requesting legislation', async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }))

  const state = await loadLegislation()

  expect(state.redirect?.options.to).toBe('/sign-in')
  expect(state.redirect?.options.search).toEqual({ redirect: path })
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(new URL(String(fetchMock.mock.calls[0]?.[0])).pathname).toBe('/api/me')
})

it('refuses invalid legislation paths without requesting them', async () => {
  for (const requestPath of [
    '/ln/ukpga/2010/15/..%2f..%2fzzprobe',
    '/ln/ukpga/2010/15/section/%3F',
  ]) {
    fetchMock.mockReset()
    fetchMock.mockResolvedValueOnce(Response.json(me))

    const state = await loadLegislation(requestPath)

    expect(state.statusCode, requestPath).toBe(404)
    expect(fetchMock, requestPath).toHaveBeenCalledTimes(1)
  }
})
