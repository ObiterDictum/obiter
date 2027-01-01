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
import type { OrganisationAgentSettings, UserRole } from '@obiter/contracts'
import { OrganisationAgentSettingsSection } from './settings-agent'

const EMPTY: OrganisationAgentSettings = {
  matterTextToModel: false,
  model: null,
  keyLastFour: null,
  keySetAt: null,
  allowUserRoutes: false,
  userRoutesMatterText: false,
}

const STORED: OrganisationAgentSettings = {
  matterTextToModel: true,
  model: {
    provider: 'anthropic',
    modelId: 'claude-sonnet-4-5',
    snapshot: 'claude-sonnet-4-5-20250929',
    baseUrl: null,
  },
  keyLastFour: 'x9Qa',
  keySetAt: '2026-11-04T09:30:00.000Z',
  allowUserRoutes: false,
  userRoutesMatterText: false,
}

let current: OrganisationAgentSettings = EMPTY
let putResponse: (body: unknown) => Response
const puts: unknown[] = []

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

beforeEach(() => {
  puts.length = 0
  current = EMPTY
  putResponse = () => json(current)
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (
        input: Parameters<typeof fetch>[0],
        init?: Parameters<typeof fetch>[1],
      ) => {
        if (String(input).endsWith('/api/agent/connections'))
          return json({ connections: [] })
        if (String(input).endsWith('/api/me/agent-model-settings'))
          return json({
            provider: 'anthropic',
            model: 'claude-sonnet-4-5',
            baseUrl: null,
            keyConfigured: false,
          })
        if (!String(input).endsWith('/api/organisations/org_1/agent-settings'))
          return json(
            { error: { code: 'not_found', message: 'No.', requestId: 'r' } },
            404,
          )
        if (init?.method === 'PUT') {
          const body: unknown = JSON.parse(String(init.body))
          puts.push(body)
          return putResponse(body)
        }
        return json(current)
      },
      { preconnect: globalThis.fetch.preconnect },
    ),
  )
})

afterEach(() => {
  cleanup()
  mock.restore()
})

function renderSection(role: UserRole) {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <OrganisationAgentSettingsSection
        organisationId="org_1"
        role={role}
        active
      />
    </QueryClientProvider>,
  )
  return screen.findByRole('region', { name: 'Agent' })
}

async function renderEditing(role: UserRole) {
  const section = await renderSection(role)
  fireEvent.click(await within(section).findByRole('button', { name: 'Edit' }))
  return section
}

describe('settings agent model, empty', () => {
  it('saving sends the provider, the trimmed model and the pasted key', async () => {
    const section = await renderSection('owner')
    fireEvent.change(
      await within(section).findByLabelText('Anthropic model id'),
      {
        target: { value: ' claude-sonnet-4-5 ' },
      },
    )
    fireEvent.change(within(section).getByLabelText('Anthropic API key'), {
      target: { value: 'sk-ant-api03-abcdefghijklmnop' },
    })
    fireEvent.click(within(section).getByRole('button', { name: 'Save model' }))
    await waitFor(() => expect(puts).toHaveLength(1))
    expect(puts[0]).toEqual({
      model: {
        provider: 'anthropic',
        modelId: 'claude-sonnet-4-5',
        snapshot: null,
        baseUrl: null,
      },
      thinking: 'off',
      key: { action: 'replace', value: 'sk-ant-api03-abcdefghijklmnop' },
    })
  })
})

describe('settings agent model, stored key', () => {
  beforeEach(() => {
    current = STORED
  })

  it('saving the model without a new key leaves the stored key alone', async () => {
    const section = await renderEditing('owner')
    fireEvent.change(
      await within(section).findByLabelText('Anthropic model id'),
      {
        target: { value: 'claude-opus-4-1' },
      },
    )
    fireEvent.click(within(section).getByRole('button', { name: 'Save model' }))
    await waitFor(() => expect(puts).toHaveLength(1))
    expect(puts[0]).toEqual({
      model: {
        provider: 'anthropic',
        modelId: 'claude-opus-4-1',
        snapshot: 'claude-sonnet-4-5-20250929',
        baseUrl: null,
      },
      thinking: 'off',
    })
  })

  it('Remove clears the stored key', async () => {
    putResponse = () => json({ ...STORED, keyLastFour: null, keySetAt: null })
    const section = await renderEditing('owner')
    fireEvent.click(
      await within(section).findByRole('button', { name: 'Remove key' }),
    )
    await waitFor(() => expect(puts).toEqual([{ key: { action: 'remove' } }]))
    expect(
      await within(section).findByLabelText('Anthropic API key'),
    ).toBeTruthy()
  })
})
