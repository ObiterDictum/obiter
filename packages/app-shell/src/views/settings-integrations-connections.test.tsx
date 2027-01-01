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
import type { IntegrationConnection } from '@obiter/contracts'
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

describe('GovernedConnectionsPanel', () => {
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
})
