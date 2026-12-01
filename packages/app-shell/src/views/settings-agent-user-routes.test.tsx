import '@obiter/test-dom'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  mock,
  spyOn,
} from 'bun:test'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type {
  OrganisationAgentSettings,
  UserAgentModelSettings,
} from '@obiter/contracts'
import { OrganisationAgentSettingsSection } from './settings-agent'
import { UserAgentModelSection } from './settings-agent-user-route'

const EMPTY: OrganisationAgentSettings = {
  matterTextToModel: false,
  model: null,
  keyLastFour: null,
  keySetAt: null,
  allowUserRoutes: false,
  userRoutesMatterText: false,
}

const ROUTE: UserAgentModelSettings = {
  provider: 'openai_compatible',
  model: 'model-v1',
  baseUrl: 'https://models.example/v1',
  keyConfigured: false,
}

let currentSettings = EMPTY
let currentRoute = ROUTE
const puts: unknown[] = []

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function renderWithClient(node: React.ReactNode) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      {node}
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  puts.length = 0
  currentSettings = EMPTY
  currentRoute = ROUTE
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (
        input: Parameters<typeof fetch>[0],
        init?: Parameters<typeof fetch>[1],
      ) => {
        const url = String(input)
        if (url.endsWith('/api/agent/connections'))
          return json({ connections: [] })
        if (url.endsWith('/api/me/agent-model-settings')) {
          if (init?.method === 'PUT') {
            const body = JSON.parse(String(init.body))
            puts.push(body)
            currentRoute = {
              ...currentRoute,
              ...body,
              keyConfigured: body.key ? true : currentRoute.keyConfigured,
            }
          }
          return json(currentRoute)
        }
        if (url.endsWith('/api/organisations/org_1/agent-settings')) {
          if (init?.method === 'PUT') {
            const body = JSON.parse(String(init.body))
            puts.push(body)
            currentSettings = { ...currentSettings, ...body }
          }
          return json(currentSettings)
        }
        return json(
          { error: { code: 'not_found', message: 'No.', requestId: 'r' } },
          404,
        )
      },
      { preconnect: globalThis.fetch.preconnect },
    ),
  )
})

afterEach(() => {
  cleanup()
  mock.restore()
})

describe('personal model route form', () => {
  it('shows only whether a key is set', async () => {
    currentRoute = { ...ROUTE, keyConfigured: true }
    renderWithClient(<UserAgentModelSection active />)
    expect(await screen.findByText(/Key set/)).toBeTruthy()
    expect(screen.queryByLabelText('API key')).toBeNull()
    expect(screen.queryByLabelText('New API key')).toBeNull()
  })

  it('asks for a key when none is set', async () => {
    renderWithClient(<UserAgentModelSection active />)
    expect(await screen.findByText('Key not set')).toBeTruthy()
    expect(screen.getByLabelText('API key').getAttribute('type')).toBe(
      'password',
    )
  })

  it('saves the write-only key without ever rendering it', async () => {
    currentRoute = { ...ROUTE, keyConfigured: true }
    const key = 'sk-user-abcdefghijklmnop'
    renderWithClient(<UserAgentModelSection active />)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Replace key' }))
    fireEvent.change(screen.getByLabelText('New API key'), {
      target: { value: key },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save route' }))
    await waitFor(() => expect(puts).toHaveLength(1))
    expect(puts[0]).toEqual({
      provider: 'openai_compatible',
      model: 'model-v1',
      baseUrl: 'https://models.example/v1',
      key: { action: 'replace', value: key },
    })
    expect(document.body.textContent).not.toContain(key)
    expect(await screen.findByText(/Key set/)).toBeTruthy()
  })
})

describe('organisation personal route policy', () => {
  it('keeps matter documents off until personal routes are allowed', async () => {
    renderWithClient(
      <OrganisationAgentSettingsSection
        organisationId="org_1"
        role="owner"
        active
      />,
    )
    const region = await screen.findByRole('region', { name: 'Agent' })
    const allow = await within(region).findByRole('switch', {
      name: 'Allow personal model routes',
    })
    const matter = within(region).getByRole('switch', {
      name: 'Send matter documents to personal model routes',
    })
    expect(matter.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(matter)
    expect(puts).toHaveLength(0)
    fireEvent.click(allow)
    await waitFor(() => expect(puts).toEqual([{ allowUserRoutes: true }]))
    fireEvent.click(
      within(region).getByRole('switch', {
        name: 'Send matter documents to personal model routes',
      }),
    )
    await waitFor(() => expect(puts).toHaveLength(2))
    expect(puts[1]).toEqual({ userRoutesMatterText: true })
  })

  it('turns matter documents off when personal routes are turned off', async () => {
    currentSettings = {
      ...EMPTY,
      allowUserRoutes: true,
      userRoutesMatterText: true,
    }
    renderWithClient(
      <OrganisationAgentSettingsSection
        organisationId="org_1"
        role="owner"
        active
      />,
    )
    const region = await screen.findByRole('region', { name: 'Agent' })
    fireEvent.click(
      await within(region).findByRole('switch', {
        name: 'Allow personal model routes',
      }),
    )
    await waitFor(() =>
      expect(puts).toEqual([
        { allowUserRoutes: false, userRoutesMatterText: false },
      ]),
    )
  })
})
