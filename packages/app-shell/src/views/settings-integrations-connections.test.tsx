import '@obiter/test-dom'
import { afterEach, describe, expect, it } from 'bun:test'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ChannelIdentity, IntegrationConnection } from '@obiter/contracts'
import { GovernedConnectionsPanel } from './settings-integrations-connections'

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
  cleanup()
})

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function renderPanel(canManage = true) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <GovernedConnectionsPanel canManage={canManage} />
    </QueryClientProvider>,
  )
}

const SAMPLE_CONNECTIONS: IntegrationConnection[] = [
  {
    id: 'conn_m365',
    provider: 'microsoft_365',
    scope: 'org',
    status: 'connected',
    displayLabel: 'Microsoft 365 Outlook',
    readOnlyOverride: true,
    toolPolicy: { read_mail: true, send_mail: false },
    hasCredentials: true,
    expiresAt: null,
    createdAt: '2026-04-01T09:00:00.000Z',
    updatedAt: '2026-04-01T09:00:00.000Z',
  },
  {
    id: 'conn_mcp',
    provider: 'custom_mcp',
    scope: 'personal',
    status: 'connected',
    displayLabel: 'Custom MCP',
    readOnlyOverride: false,
    toolPolicy: { query_records: true, mutate_records: false },
    hasCredentials: true,
    expiresAt: null,
    createdAt: '2026-04-02T10:00:00.000Z',
    updatedAt: '2026-04-02T10:00:00.000Z',
  },
]

const SAMPLE_IDENTITIES: ChannelIdentity[] = [
  {
    id: 'cid_slack',
    platform: 'slack',
    externalTenantId: 'T04OBITER',
    externalUserId: 'U01KARL99',
    externalHandle: '@karl',
    verifiedAt: '2026-04-01T09:15:00.000Z',
    createdAt: '2026-04-01T09:15:00.000Z',
  },
]

describe('GovernedConnectionsPanel', () => {
  it('renders active connections with scope, read-only badges, and verified channel identities', async () => {
    globalThis.fetch = Object.assign(
      async (input: string | URL | Request) => {
        const url = String(input)
        if (url.endsWith('/api/integrations/connections')) {
          return jsonResponse({ connections: SAMPLE_CONNECTIONS })
        }
        if (url.endsWith('/api/integrations/channel-identities')) {
          return jsonResponse({ identities: SAMPLE_IDENTITIES })
        }
        return jsonResponse({}, 404)
      },
      { preconnect: () => {} },
    )

    renderPanel(true)

    expect(await screen.findByText('Microsoft 365 Outlook')).toBeTruthy()
    expect(screen.getByText('Organisation')).toBeTruthy()
    expect(screen.getByText('Personal')).toBeTruthy()
    expect(screen.getByText('Writes gated')).toBeTruthy()
    expect(screen.getByText('@karl')).toBeTruthy()
    expect(screen.getByText('Verified')).toBeTruthy()
  })

  it('toggles read-only override via PATCH and revokes a connection via DELETE', async () => {
    const calls: Array<{ url: string; method: string; body?: string }> = []
    let connections = [...SAMPLE_CONNECTIONS]

    globalThis.fetch = Object.assign(
      async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        calls.push({
          url,
          method,
          body: typeof init?.body === 'string' ? init.body : undefined,
        })
        if (url.endsWith('/api/integrations/connections') && method === 'GET') {
          return jsonResponse({ connections })
        }
        if (
          url.endsWith('/api/integrations/connections/conn_m365/policy') &&
          method === 'PATCH'
        ) {
          const updated: IntegrationConnection = {
            ...connections[0],
            readOnlyOverride: false,
          }
          connections = [updated, connections[1]]
          return jsonResponse({ connection: updated })
        }
        if (
          url.endsWith('/api/integrations/connections/conn_mcp') &&
          method === 'DELETE'
        ) {
          connections = connections.filter((item) => item.id !== 'conn_mcp')
          return new Response(null, { status: 204 })
        }
        if (url.endsWith('/api/integrations/channel-identities')) {
          return jsonResponse({ identities: [] })
        }
        return jsonResponse({}, 404)
      },
      { preconnect: () => {} },
    )

    renderPanel(true)
    await screen.findByText('Microsoft 365 Outlook')

    fireEvent.click(
      screen.getByRole('switch', {
        name: 'Read-only mode for Microsoft 365 Outlook',
      }),
    )
    await waitFor(() => {
      const patchCall = calls.find((call) => call.method === 'PATCH')
      expect(patchCall?.url).toContain(
        '/api/integrations/connections/conn_m365/policy',
      )
      expect(patchCall?.body).toContain('"readOnlyOverride":false')
    })

    fireEvent.click(screen.getByRole('button', { name: 'Revoke Custom MCP' }))
    await waitFor(() => {
      expect(screen.queryByText('Custom MCP')).toBeNull()
    })
  })

  it('creates a governed connection and links/unlinks a channel identity', async () => {
    let connections: IntegrationConnection[] = []
    let identities: ChannelIdentity[] = []

    globalThis.fetch = Object.assign(
      async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        if (url.endsWith('/api/integrations/connections') && method === 'GET') {
          return jsonResponse({ connections })
        }
        if (
          url.endsWith('/api/integrations/connections') &&
          method === 'POST'
        ) {
          const created: IntegrationConnection = {
            id: 'conn_new',
            provider: 'microsoft_365',
            scope: 'personal',
            status: 'connected',
            displayLabel: 'My Mailbox',
            readOnlyOverride: true,
            toolPolicy: {},
            hasCredentials: true,
            expiresAt: null,
            createdAt: '2026-04-03T10:00:00.000Z',
            updatedAt: '2026-04-03T10:00:00.000Z',
          }
          connections = [created]
          return jsonResponse({ connection: created }, 201)
        }
        if (
          url.endsWith('/api/integrations/channel-identities') &&
          method === 'GET'
        ) {
          return jsonResponse({ identities })
        }
        if (
          url.endsWith('/api/integrations/channel-identities') &&
          method === 'POST'
        ) {
          const created: ChannelIdentity = {
            id: 'cid_new',
            platform: 'slack',
            externalTenantId: 'T04OBITER',
            externalUserId: 'U99NEW',
            externalHandle: '@karl',
            verifiedAt: '2026-04-03T10:05:00.000Z',
            createdAt: '2026-04-03T10:05:00.000Z',
          }
          identities = [created]
          return jsonResponse({ identity: created }, 201)
        }
        if (
          url.endsWith('/api/integrations/channel-identities/cid_new') &&
          method === 'DELETE'
        ) {
          identities = []
          return new Response(null, { status: 204 })
        }
        return jsonResponse({}, 404)
      },
      { preconnect: () => {} },
    )

    renderPanel(true)
    await screen.findByText(/No governed connections configured yet/)

    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    expect(screen.getByText(/encrypted at rest via AES-256-GCM/i)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Display label'), {
      target: { value: 'My Mailbox' },
    })
    fireEvent.change(screen.getByLabelText('API token or secret'), {
      target: { value: 'secret-token-value' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save connection' }))
    expect(await screen.findByText('My Mailbox')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Link identity' }))
    fireEvent.change(screen.getByLabelText('External handle'), {
      target: { value: '@karl' },
    })
    fireEvent.change(screen.getByLabelText('External tenant ID'), {
      target: { value: 'T04OBITER' },
    })
    fireEvent.change(screen.getByLabelText('External user ID'), {
      target: { value: 'U99NEW' },
    })
    const submitButtons = screen.getAllByRole('button', {
      name: 'Link identity',
    })
    fireEvent.click(submitButtons[submitButtons.length - 1])
    expect(await screen.findByText('@karl')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Unlink @karl' }))
    await waitFor(() => {
      expect(screen.queryByText('@karl')).toBeNull()
    })
  })
})
