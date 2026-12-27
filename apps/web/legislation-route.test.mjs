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

it('redirects to sign-in when legislation returns 401 after the account check', async () => {
  fetchMock
    .mockResolvedValueOnce(Response.json(me))
    .mockImplementation(async () => new Response(null, { status: 401 }))

  const state = await loadLegislation()

  expect(state.redirect?.options.to).toBe('/sign-in')
  expect(state.redirect?.options.search).toEqual({ redirect: path })
  expect(new URL(String(fetchMock.mock.calls[1]?.[0])).pathname).toBe(
    '/api/search/legislation/ukpga/2010/15',
  )
})

it('keeps a missing Act as not found', async () => {
  fetchMock
    .mockResolvedValueOnce(Response.json(me))
    .mockResolvedValueOnce(new Response(null, { status: 404 }))

  const state = await loadLegislation()

  expect(state.statusCode).toBe(404)
  expect(state.redirect).toBeUndefined()
})

it('loads every supported legislation type from its link', async () => {
  for (const identity of [
    'ukpga/2010/15',
    'asp/2024/1',
    'asc/2024/1',
    'anaw/2006/1',
    'mwa/2011/1',
    'nia/2011/5',
    'nisi/1996/1919',
    'uksi/1998/3132',
  ]) {
    fetchMock.mockReset()
    fetchMock.mockImplementation(async (input) => {
      const url = new URL(String(input))
      return url.pathname === '/api/me'
        ? Response.json(me)
        : Response.json({ act: {} })
    })

    const state = await loadLegislation(`/ln/${identity}`)

    expect(state.statusCode, identity).toBe(200)
    expect(state.redirect, identity).toBeUndefined()
    expect(
      new URL(String(fetchMock.mock.calls[1]?.[0])).pathname,
      identity,
    ).toBe(`/api/search/legislation/${identity}`)
  }
})

it('returns not found for an unknown legislation type without requesting it', async () => {
  fetchMock.mockResolvedValueOnce(Response.json(me))

  const state = await loadLegislation('/ln/unknown/2024/1')

  expect(state.statusCode).toBe(404)
  expect(fetchMock).toHaveBeenCalledTimes(1)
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

it('adds noindex metadata when a signed-in reader opens an Act', async () => {
  fetchMock
    .mockResolvedValueOnce(Response.json(me))
    .mockResolvedValueOnce(Response.json({ act: {} }))

  const state = await loadLegislation()

  expect(state.statusCode).toBe(200)
  expect(state.matches.at(-1)?.meta).toContainEqual({
    name: 'robots',
    content: 'noindex, nofollow, noarchive',
  })
})
