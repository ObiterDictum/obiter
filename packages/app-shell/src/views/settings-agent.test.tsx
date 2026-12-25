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
  MeResponse,
  OrganisationAgentSettings,
  UserRole,
} from '@obiter/contracts'
import {
  AgentSection,
  OrganisationAgentSettingsSection,
} from './settings-agent'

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

describe('settings agent conversation history notice', () => {
  it('states that conversation history is kept on Obiter servers as well as this device', async () => {
    const me: MeResponse = {
      user: {
        id: 'usr_1',
        email: 'owner@obiter.dev',
        name: 'Imogen Hartley',
        role: 'owner',
      },
      organisation: {
        id: 'org_1',
        name: 'Ashcombe Chambers',
        plan: 'private_beta',
      },
    }
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <AgentSection me={me} active />
      </QueryClientProvider>,
    )
    expect(
      await screen.findByRole('heading', { name: 'Conversation history' }),
    ).toBeTruthy()
    expect(
      screen.getByText(
        "Conversation history is currently stored on Obiter's servers as well as on this device. Clearing site data removes only the copy in this browser. Matter chats and shared responses are stored on Obiter's servers.",
      ),
    ).toBeTruthy()
  })
})

describe('settings agent model, empty', () => {
  it('an owner with nothing configured is asked for a model and a key', async () => {
    const section = await renderSection('owner')
    expect(
      await within(section).findByLabelText('Anthropic model id'),
    ).toBeTruthy()
    expect(
      within(section).getByLabelText('Anthropic API key').getAttribute('type'),
    ).toBe('password')
    expect(within(section).queryByText(/Key ending/)).toBeNull()
    expect(
      within(section).getByText(
        /Runs are refused until a model and key are set/,
      ),
    ).toBeTruthy()
  })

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

  it('OpenAI compatible shows the base URL field and sends the target route', async () => {
    const section = await renderSection('owner')
    expect(within(section).queryByLabelText('Base URL')).toBeNull()
    await within(section).findByLabelText('Anthropic model id')
    fireEvent.click(
      within(section).getByRole('button', { name: 'OpenAI compatible' }),
    )
    expect(within(section).getByLabelText('Base URL')).toBeTruthy()
    fireEvent.change(within(section).getByLabelText('Base URL'), {
      target: { value: 'https://api.subq.ai/v1' },
    })
    fireEvent.change(
      within(section).getByLabelText('OpenAI compatible model id'),
      { target: { value: 'subq-savant-latest' } },
    )
    fireEvent.change(
      within(section).getByLabelText('OpenAI compatible API key'),
      { target: { value: 'subq-secret-1234567890' } },
    )
    fireEvent.click(within(section).getByRole('button', { name: 'Save model' }))
    await waitFor(() => expect(puts).toHaveLength(1))
    expect(puts[0]).toEqual({
      model: {
        provider: 'openai_compatible',
        modelId: 'subq-savant-latest',
        snapshot: null,
        baseUrl: 'https://api.subq.ai/v1',
      },
      thinking: 'off',
      key: { action: 'replace', value: 'subq-secret-1234567890' },
    })
  })

  it('a model id in the wrong format is caught before it is sent', async () => {
    const section = await renderSection('admin')
    fireEvent.change(
      await within(section).findByLabelText('Anthropic model id'),
      {
        target: { value: 'gpt-5' },
      },
    )
    fireEvent.click(within(section).getByRole('button', { name: 'Save model' }))
    expect(
      await within(section).findByText(
        'Anthropic model ids look like claude-sonnet-4-5.',
      ),
    ).toBeTruthy()
    expect(puts).toHaveLength(0)
  })
})

describe('settings agent model, stored key', () => {
  beforeEach(() => {
    current = STORED
  })

  it('a configured account shows a one-line summary until Edit', async () => {
    const section = await renderSection('owner')
    expect(await within(section).findByText(/Key ending x9Qa/)).toBeTruthy()
    expect(within(section).queryByLabelText('Anthropic model id')).toBeNull()
    fireEvent.click(within(section).getByRole('button', { name: 'Edit' }))
    expect(
      await within(section).findByLabelText('Anthropic model id'),
    ).toBeTruthy()
    fireEvent.click(within(section).getByRole('button', { name: 'Cancel' }))
    expect(within(section).queryByLabelText('Anthropic model id')).toBeNull()
  })

  it('shows only the last four characters and the date the key was set', async () => {
    const section = await renderEditing('owner')
    expect(
      await within(section).findByText('Key ending x9Qa, set 4 Nov 2026'),
    ).toBeTruthy()
    expect(within(section).queryByLabelText('Anthropic API key')).toBeNull()
  })

  it('Replace opens an empty password field for the new key', async () => {
    const section = await renderEditing('owner')
    fireEvent.click(
      await within(section).findByRole('button', { name: 'Replace key' }),
    )
    const field = within(section).getByLabelText('New Anthropic API key')
    expect(field.getAttribute('type')).toBe('password')
    expect((field as HTMLInputElement).value).toBe('')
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

describe('settings agent model, member', () => {
  it('a member sees the provider and model read-only and cannot change them', async () => {
    current = { ...STORED, keyLastFour: null, keySetAt: null }
    const section = await renderSection('member')
    expect(await within(section).findByText('Anthropic')).toBeTruthy()
    expect(within(section).getByText('claude-sonnet-4-5')).toBeTruthy()
    expect(within(section).queryByRole('textbox')).toBeNull()
    expect(within(section).queryByRole('button')).toBeNull()
    expect(within(section).queryByText(/Key ending/)).toBeNull()
    expect(
      within(section).getAllByText('Only an owner or admin can change this.'),
    ).not.toHaveLength(0)
  })

  it('a member of an organisation with no model is told runs are refused', async () => {
    const section = await renderSection('member')
    expect(
      await within(section).findByText(
        'No model is set for this organisation.',
      ),
    ).toBeTruthy()
  })
})

describe('settings agent model, save error', () => {
  it('a key the provider rejects shows the server message and keeps the form', async () => {
    putResponse = () =>
      json(
        {
          error: {
            code: 'agent_key_rejected',
            message: 'Anthropic rejected this key.',
            requestId: 'r',
          },
        },
        422,
      )
    const section = await renderSection('owner')
    fireEvent.change(
      await within(section).findByLabelText('Anthropic model id'),
      {
        target: { value: 'claude-sonnet-4-5' },
      },
    )
    fireEvent.change(within(section).getByLabelText('Anthropic API key'), {
      target: { value: 'sk-ant-api03-abcdefghijklmnop' },
    })
    fireEvent.click(within(section).getByRole('button', { name: 'Save model' }))
    expect((await within(section).findByRole('alert')).textContent).toBe(
      'Anthropic rejected this key.',
    )
    expect(
      (within(section).getByLabelText('Anthropic API key') as HTMLInputElement)
        .value,
    ).toBe('sk-ant-api03-abcdefghijklmnop')
  })

  it('keeps the matter documents switch for an owner', async () => {
    const section = await renderSection('owner')
    expect(
      await within(section).findByRole('switch', {
        name: 'Send matter documents to the model provider',
      }),
    ).toBeTruthy()
  })
})

describe('settings agent model, local Ollama', () => {
  it('lets an owner select Ollama, pick a preset, and save without an API key', async () => {
    const section = await renderSection('owner')
    fireEvent.click(
      await within(section).findByRole('button', { name: 'Ollama' }),
    )
    expect(within(section).getByText('Zero egress · Local')).toBeTruthy()
    expect(
      (within(section).getByLabelText('Base URL') as HTMLInputElement).value,
    ).toBe('http://127.0.0.1:11434')
    expect(
      within(section).getByLabelText('Bearer token (optional)'),
    ).toBeTruthy()
    fireEvent.click(
      within(section).getByRole('button', { name: 'llama3.3:70b' }),
    )
    fireEvent.click(within(section).getByRole('button', { name: 'Save model' }))
    await waitFor(() => expect(puts).toHaveLength(1))
    expect(puts[0]).toEqual({
      thinking: 'off',
      model: {
        provider: 'ollama',
        modelId: 'llama3.3:70b',
        snapshot: null,
        baseUrl: 'http://127.0.0.1:11434',
      },
    })
  })

  it('rejects an invalid Ollama base URL before calling the server', async () => {
    const section = await renderSection('owner')
    fireEvent.click(
      await within(section).findByRole('button', { name: 'Ollama' }),
    )
    fireEvent.change(within(section).getByLabelText('Base URL'), {
      target: { value: 'ftp://127.0.0.1:11434' },
    })
    fireEvent.change(within(section).getByLabelText('Ollama model id'), {
      target: { value: 'qwen2.5:32b' },
    })
    fireEvent.click(within(section).getByRole('button', { name: 'Save model' }))
    expect(
      await within(section).findByText(
        'URL must use HTTP or HTTPS without embedded credentials.',
      ),
    ).toBeTruthy()
    expect(puts).toHaveLength(0)
  })

  it('renders a configured Ollama model summary with the Zero egress · Local badge without a key', async () => {
    current = {
      ...EMPTY,
      matterTextToModel: true,
      model: {
        provider: 'ollama',
        modelId: 'qwen2.5:32b',
        snapshot: null,
        baseUrl: 'http://127.0.0.1:11434',
      },
    }
    const section = await renderSection('owner')
    expect(await within(section).findByText('qwen2.5:32b')).toBeTruthy()
    expect(within(section).getByText('Zero egress · Local')).toBeTruthy()
    expect(
      within(section).getByText('http://127.0.0.1:11434 · No API key required'),
    ).toBeTruthy()
  })
})
