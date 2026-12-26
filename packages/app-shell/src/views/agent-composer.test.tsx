import '@obiter/test-dom'
import { afterEach, expect, it, mock, spyOn } from 'bun:test'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { AgentSession, MeResponse } from '@obiter/contracts'
import { AgentComposer } from './agent-composer'
import { conversationTitle, sessionKeys } from '../agent-sessions'

let calls: Array<{ url: string; body: unknown }> = []
let conflict = false
const sonnet = {
  id: 'claude-sonnet-5-5',
  provider: 'anthropic',
  label: 'Claude Sonnet 5.5',
  description: 'Balanced research',
  thinkingLevels: ['off', 'low', 'medium', 'high'],
  defaultThinking: 'medium',
} as const
const opus = {
  id: 'claude-opus-5-5',
  provider: 'anthropic',
  label: 'Claude Opus 5.5',
  description: 'Deep analysis',
  thinkingLevels: ['low', 'medium', 'high'],
  defaultThinking: 'medium',
} as const
const localLlama = {
  id: 'ollama:llama3.3:70b',
  provider: 'ollama',
  group: 'Local Ollama',
  label: 'Llama 3.3 70B',
  description: 'Zero-egress local model',
  thinkingLevels: ['off'],
  defaultThinking: 'off',
} as const
let models: Array<typeof sonnet | typeof opus | typeof localLlama> = [sonnet]
let client: QueryClient
const researchSession: AgentSession = {
  id: 's1',
  model: 'claude-sonnet-5-5',
  thinking: 'medium',
  matterId: null,
  title: 'Research question',
  mode: 'supervised',
  taint: 'clean',
  turnCount: 1,
  activeRunId: null,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
}
function meResponse(requireSafeEgress?: boolean): MeResponse {
  return {
    user: {
      id: 'usr_1',
      email: 'lawyer@example.test',
      name: 'A. Lawyer',
      role: 'member',
    },
    organisation: {
      id: 'org_1',
      name: 'Example LLP',
      plan: 'private_beta',
      ...(requireSafeEgress === undefined ? {} : { requireSafeEgress }),
    },
  }
}
function setRequirement(requireSafeEgress?: boolean) {
  act(() => {
    client.setQueryData(['current-user'], meResponse(requireSafeEgress))
  })
}
function setup(
  matterId: string | null = null,
  live = false,
  options: {
    requireSafeEgress?: boolean | 'missing'
    session?: AgentSession
    meError?: boolean
    deferMe?: Promise<void>
    matterError?: boolean
    matterOrganisationId?: string
    deferCreateSession?: Promise<void>
    turnResponder?: (body: unknown) => Response | Promise<Response>
  } = {},
) {
  calls = []
  const sessionMatterId = options.session ? options.session.matterId : matterId
  const requireSafeEgress = options.requireSafeEgress ?? 'missing'
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        const url = String(input)
        if (url.endsWith('/api/agent/models'))
          return Response.json({
            models,
            default: 'claude-sonnet-5-5',
            defaultThinking: 'medium',
          })
        if (url.endsWith('/api/me')) {
          if (options.deferMe) await options.deferMe
          if (options.meError)
            return Response.json(
              {
                error: {
                  code: 'internal_error',
                  message: 'No.',
                  requestId: 'req_test',
                },
              },
              { status: 500 },
            )
          const me = meResponse(
            typeof requireSafeEgress === 'boolean'
              ? requireSafeEgress
              : undefined,
          )
          return Response.json({
            ...me,
            organisation: sessionMatterId === null ? null : me.organisation,
          })
        }
        if (url.endsWith('/api/matters/mtr_1')) {
          if (options.matterError)
            return Response.json(
              {
                error: {
                  code: 'internal_error',
                  message: 'No.',
                  requestId: 'req_test',
                },
              },
              { status: 500 },
            )
          return Response.json({
            matter: {
              id: 'mtr_1',
              organisationId: options.matterOrganisationId ?? 'org_1',
            },
          })
        }
        const body = init?.body ? JSON.parse(String(init.body)) : null
        calls.push({ url, body })
        if (url.endsWith('/turns')) {
          if (options.turnResponder) return await options.turnResponder(body)
          return Response.json(
            conflict
              ? {
                  error: {
                    code: 'agent_session_busy',
                    message: 'Busy',
                    requestId: 'req_test',
                  },
                }
              : { run: {} },
            { status: conflict ? 409 : 202 },
          )
        }
        if (url.endsWith('/api/agent-sessions')) {
          if (options.deferCreateSession) await options.deferCreateSession
          return Response.json({ session: { id: 's1' } })
        }
        return Response.json({ session: { id: 's1' } })
      },
      { preconnect: globalThis.fetch.preconnect },
    ),
  )
  const sent = mock()
  client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <AgentComposer
        matterId={matterId}
        session={options.session}
        sessionId={options.session?.id}
        live={live}
        onSent={sent}
      />
    </QueryClientProvider>,
  )
  return sent
}
afterEach(() => {
  cleanup()
  mock.restore()
  conflict = false
  models = [sonnet]
})
it('creates a private session and posts its first turn before handing off to the thread', async () => {
  const sent = setup()
  const message = screen.getByRole('textbox', { name: 'Message' })
  fireEvent.change(message, { target: { value: 'Explain negligence' } })
  fireEvent.keyDown(message, { key: 'Enter', shiftKey: true })
  expect(calls).toHaveLength(0)
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  fireEvent.keyDown(message, { key: 'Enter' })
  await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
  expect(calls.map((call) => call.body)).toEqual([
    {
      model: 'claude-sonnet-5-5',
      thinking: 'medium',
      matterId: null,
      title: 'Explain negligence',
      mode: 'supervised',
      idempotencyKey: expect.any(String),
    },
    {
      model: 'claude-sonnet-5-5',
      thinking: 'medium',
      kind: 'follow_up',
      text: 'Explain negligence',
      idempotencyKey: expect.any(String),
    },
  ])
})
it('disables messages while a run is live and explains why', async () => {
  setup(null, true)
  expect(
    screen.getByRole('textbox', { name: 'Message' }).hasAttribute('disabled'),
  ).toBe(true)
  expect(
    (
      await screen.findByRole('button', { name: 'Sonnet 5.5 · Medium' })
    ).hasAttribute('disabled'),
  ).toBe(true)
  expect(screen.getByText(/Wait for the current answer/)).toBeTruthy()
})
it('shows conflicts inline and reuses the turn key on retry without recreating the session', async () => {
  conflict = true
  const sent = setup()
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
    target: { value: 'Explain negligence' },
  })
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect((await screen.findByRole('alert')).textContent).toContain(
    'An answer is already in progress',
  )
  const first = calls[1]?.body
  conflict = false
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
  expect(calls).toHaveLength(3)
  expect(calls[1]?.body).not.toHaveProperty('safeEgress')
  expect(calls[2]?.body).toEqual(first)
})
it('shows the level in the pill and offers every supported level in one menu', async () => {
  setup()
  fireEvent.click(
    await screen.findByRole('button', { name: 'Sonnet 5.5 · Medium' }),
  )
  const menu = await screen.findByRole('dialog', {
    name: 'Model and thinking',
  })
  expect(
    screen
      .getByRole('radio', { name: /Sonnet 5.5/ })
      .getAttribute('aria-checked'),
  ).toBe('true')
  const levels = within(screen.getByRole('radiogroup', { name: 'Thinking' }))
  expect(
    levels
      .getAllByRole('radio')
      .map((level) => [level.textContent, level.getAttribute('aria-checked')]),
  ).toEqual([
    ['Off', 'false'],
    ['Low', 'false'],
    ['Medium', 'true'],
    ['High', 'false'],
  ])
  fireEvent.click(levels.getByRole('radio', { name: 'High' }))
  expect(
    levels.getByRole('radio', { name: 'High' }).getAttribute('aria-checked'),
  ).toBe('true')
  expect(menu.isConnected).toBe(true)
  expect(screen.getByRole('button', { name: 'Sonnet 5.5 · High' })).toBeTruthy()
})

it('keeps the level when the model changes and sends it with the new model', async () => {
  models = [sonnet, opus]
  const sent = setup()
  fireEvent.click(
    await screen.findByRole('button', { name: 'Sonnet 5.5 · Medium' }),
  )
  fireEvent.click(
    within(screen.getByRole('radiogroup', { name: 'Thinking' })).getByRole(
      'radio',
      { name: 'High' },
    ),
  )
  fireEvent.click(screen.getByRole('radio', { name: /Opus 5.5/ }))
  await screen.findByRole('button', { name: 'Opus 5.5 · High' })
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
    target: { value: 'Explain negligence' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
  expect(calls[0]?.body).toMatchObject({
    model: 'claude-opus-5-5',
    thinking: 'high',
  })
})

it('trims conversation titles at a word boundary within eighty characters', () => {
  expect(conversationTitle('  short title  ')).toBe('short title')
  expect(conversationTitle('word '.repeat(20))).toBe(
    'word '.repeat(15) + 'word',
  )
})
it('keeps the Message name with a hidden label and grows the editor up to eight lines', () => {
  setup()
  const message = screen.getByRole('textbox', { name: 'Message' })
  expect(screen.getByText('Message').className).toBe('sr-only')
  Object.defineProperty(message, 'scrollHeight', {
    configurable: true,
    value: 120,
  })
  fireEvent.change(message, { target: { value: 'A\nB\nC' } })
  expect(message.style.height).toBe('120px')
  Object.defineProperty(message, 'scrollHeight', {
    configurable: true,
    value: 400,
  })
  fireEvent.change(message, { target: { value: 'Longer question' } })
  expect(message.style.height).toBe('192px')
})

it('invites questions about the matter inside a matter and about the law elsewhere', () => {
  setup('mtr_1')
  expect(
    screen
      .getByRole('textbox', { name: 'Message' })
      .getAttribute('placeholder'),
  ).toBe('Ask about this matter…')
  cleanup()
  setup()
  expect(
    screen
      .getByRole('textbox', { name: 'Message' })
      .getAttribute('placeholder'),
  ).toBe('Ask about case law or legislation…')
})

it('describes the matter Safe on and off states when the organisation does not require it and sends the chosen state', async () => {
  const sent = setup('mtr_1', false, { requireSafeEgress: false })
  const toggle = await screen.findByRole('button', { name: 'Safe' })
  await waitFor(() => expect(toggle.hasAttribute('disabled')).toBe(false))
  expect(toggle.getAttribute('aria-pressed')).toBe('true')
  const onDescription = screen.getByText(
    'Hides this matter\'s name, client reference and document names when it recognises them. Misspellings, nicknames, initials, parts of a document\'s name and general names like "Lease" may still be sent.',
  )
  expect(toggle.getAttribute('aria-describedby')).toBe(onDescription.id)
  expect(
    screen
      .getByRole('textbox', { name: 'Message' })
      .getAttribute('aria-describedby'),
  ).toBe(onDescription.id)
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-pressed')).toBe('false')
  expect(toggle.textContent).toBe('Safe off')
  expect(
    screen.getByText('What you type is sent to the model as written.'),
  ).toBeTruthy()
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
    target: { value: 'Summarise the supplier dispute' },
  })
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
  expect(calls[1]?.body).toMatchObject({
    kind: 'follow_up',
    safeEgress: false,
    text: 'Summarise the supplier dispute',
  })
})

it('defaults Safe to on inside a matter and sends the safe flag', async () => {
  const sent = setup('mtr_1', false, { requireSafeEgress: false })
  const toggle = await screen.findByRole('button', { name: 'Safe' })
  await waitFor(() => expect(toggle.hasAttribute('disabled')).toBe(false))
  expect(toggle.getAttribute('aria-pressed')).toBe('true')
  expect(
    screen.getByText(
      'Hides this matter\'s name, client reference and document names when it recognises them. Misspellings, nicknames, initials, parts of a document\'s name and general names like "Lease" may still be sent.',
    ),
  ).toBeTruthy()
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
    target: { value: 'Summarise the supplier dispute' },
  })
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
  expect(calls[1]?.body).toMatchObject({
    kind: 'follow_up',
    safeEgress: true,
    text: 'Summarise the supplier dispute',
  })
})

it('uses cautious Safe off wording when the organisation requirement is missing or its settings fail to load', async () => {
  for (const options of [
    { requireSafeEgress: 'missing' as const },
    { meError: true },
  ]) {
    const sent = setup('mtr_1', false, options)
    const toggle = await screen.findByRole('button', { name: 'Safe' })
    await waitFor(() => expect(toggle.hasAttribute('disabled')).toBe(false))
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect(
      screen.getByText(
        'Hides this matter\'s name, client reference and document names when it recognises them. Misspellings, nicknames, initials, parts of a document\'s name and general names like "Lease" may still be sent.',
      ),
    ).toBeTruthy()
    expect(screen.queryByText(/Required by your organisation/)).toBeNull()
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    expect(
      screen.getByText(
        "Safe is off. Your organisation's settings may still hide some names.",
      ),
    ).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
      target: { value: 'Summarise the supplier dispute' },
    })
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
      ).toBe(false),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
    expect(calls[1]?.body).toMatchObject({
      kind: 'follow_up',
      safeEgress: false,
    })
    cleanup()
    mock.restore()
  }
})

it('does not apply the current organisation requirement to a matter from another organisation and sends the chosen state', async () => {
  const sent = setup('mtr_1', false, {
    requireSafeEgress: true,
    matterOrganisationId: 'org_other',
  })
  const toggle = await screen.findByRole('button', { name: 'Safe' })
  await waitFor(() => expect(toggle.hasAttribute('disabled')).toBe(false))
  expect(toggle.getAttribute('aria-pressed')).toBe('true')
  expect(screen.queryByText(/Required by your organisation/)).toBeNull()
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-pressed')).toBe('false')
  expect(
    screen.getByText(
      "Safe is off. Your organisation's settings may still hide some names.",
    ),
  ).toBeTruthy()
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
    target: { value: 'Summarise the supplier dispute' },
  })
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
  expect(calls[1]?.body).toMatchObject({
    kind: 'follow_up',
    safeEgress: false,
    text: 'Summarise the supplier dispute',
  })
})

it('keeps Safe on and disabled while the organisation requirement loads, then allows turning it off', async () => {
  let releaseMe: () => void = () => {}
  const deferredMe = new Promise<void>((resolve) => {
    releaseMe = resolve
  })
  setup('mtr_1', false, {
    requireSafeEgress: false,
    deferMe: deferredMe,
  })
  const toggle = await screen.findByRole('button', { name: 'Safe' })
  expect(toggle.getAttribute('aria-pressed')).toBe('true')
  expect(toggle.hasAttribute('disabled')).toBe(true)
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-pressed')).toBe('true')
  releaseMe()
  await waitFor(() => expect(toggle.hasAttribute('disabled')).toBe(false))
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-pressed')).toBe('false')
  expect(
    screen.getByText('What you type is sent to the model as written.'),
  ).toBeTruthy()
})

it('locks Safe on when the organisation requires it and sends true', async () => {
  const sent = setup('mtr_1', false, { requireSafeEgress: true })
  const toggle = await screen.findByRole('button', { name: 'Safe' })
  await screen.findByText(/Required by your organisation/)
  expect(toggle.getAttribute('aria-pressed')).toBe('true')
  expect(toggle.getAttribute('aria-disabled')).toBe('true')
  expect(toggle.hasAttribute('disabled')).toBe(false)
  expect(
    screen.getByText(
      'Required by your organisation. Hides this matter\'s name, client reference and document names when it recognises them, but misspellings, nicknames, initials, parts of a document\'s name and general names like "Lease" may still be sent.',
    ),
  ).toBeTruthy()
  toggle.focus()
  expect(document.activeElement).toBe(toggle)
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
    target: { value: 'Summarise the supplier dispute' },
  })
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
  expect(calls[1]?.body).toMatchObject({
    kind: 'follow_up',
    safeEgress: true,
    text: 'Summarise the supplier dispute',
  })
})

it('ignores clicks on the locked Safe control and keeps the retry key unchanged', async () => {
  conflict = true
  const sent = setup('mtr_1', false, { requireSafeEgress: true })
  await screen.findByText(/Required by your organisation/)
  const toggle = screen.getByRole('button', { name: 'Safe' })
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
    target: { value: 'Summarise the supplier dispute' },
  })
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect((await screen.findByRole('alert')).textContent).toContain(
    'An answer is already in progress',
  )
  const first = calls[1]?.body
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-pressed')).toBe('true')
  conflict = false
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
  expect(calls).toHaveLength(3)
  expect(calls[2]?.body).toEqual(first)
  expect(calls[2]?.body).toMatchObject({ safeEgress: true })
})

it('locks Safe on and sends true when the requirement arrives after Safe was turned off', async () => {
  const sent = setup('mtr_1', false, { requireSafeEgress: false })
  const toggle = await screen.findByRole('button', { name: 'Safe' })
  await waitFor(() => expect(toggle.hasAttribute('disabled')).toBe(false))
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-pressed')).toBe('false')
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
    target: { value: 'Summarise the supplier dispute' },
  })
  setRequirement(true)
  await screen.findByText(/Required by your organisation/)
  expect(toggle.getAttribute('aria-pressed')).toBe('true')
  expect(toggle.getAttribute('aria-disabled')).toBe('true')
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
  expect(calls[1]?.body).toMatchObject({
    kind: 'follow_up',
    safeEgress: true,
    text: 'Summarise the supplier dispute',
  })
})

it('keeps the turn key when the requirement arrives before a retry and sends true', async () => {
  conflict = true
  const sent = setup('mtr_1', false, { requireSafeEgress: false })
  const toggle = await screen.findByRole('button', { name: 'Safe' })
  await waitFor(() => expect(toggle.hasAttribute('disabled')).toBe(false))
  fireEvent.click(toggle)
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
    target: { value: 'Summarise the supplier dispute' },
  })
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect((await screen.findByRole('alert')).textContent).toContain(
    'An answer is already in progress',
  )
  const first = calls[1]?.body as {
    idempotencyKey?: string
    safeEgress?: boolean
  }
  expect(first.safeEgress).toBe(false)
  conflict = false
  setRequirement(true)
  await screen.findByText(/Required by your organisation/)
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
  const retry = calls[2]?.body as {
    idempotencyKey?: string
    safeEgress?: boolean
  }
  expect(retry.safeEgress).toBe(true)
  expect(retry.idempotencyKey).toBe(first.idempotencyKey)
})

it('keeps one answer and reloads when a lost reply is retried after the requirement changes', async () => {
  const accepted = new Map<
    string,
    { idempotencyKey: string; safeEgress?: boolean }
  >()
  const sent = setup('mtr_1', false, {
    requireSafeEgress: false,
    turnResponder: (body) => {
      const request = body as { idempotencyKey: string; safeEgress?: boolean }
      const existing = accepted.get(request.idempotencyKey)
      if (!existing) {
        accepted.set(request.idempotencyKey, request)
        throw new TypeError('Failed to fetch')
      }
      if (existing.safeEgress !== request.safeEgress)
        return Response.json(
          {
            error: {
              code: 'idempotency_conflict',
              message: 'Conflict.',
              requestId: 'req_test',
            },
          },
          { status: 409 },
        )
      return Response.json({ run: {} })
    },
  })
  const invalidate = spyOn(client, 'invalidateQueries')
  const toggle = await screen.findByRole('button', { name: 'Safe' })
  await waitFor(() => expect(toggle.hasAttribute('disabled')).toBe(false))
  fireEvent.click(toggle)
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
    target: { value: 'Summarise the supplier dispute' },
  })
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByRole('alert')
  setRequirement(true)
  await screen.findByText(/Required by your organisation/)
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Your first message was already received.',
  )
  const turnCalls = calls.filter((call) => call.url.endsWith('/turns'))
  expect(turnCalls).toHaveLength(2)
  const first = turnCalls[0]?.body as {
    idempotencyKey: string
    safeEgress?: boolean
  }
  const retry = turnCalls[1]?.body as {
    idempotencyKey: string
    safeEgress?: boolean
  }
  expect(first.safeEgress).toBe(false)
  expect(retry.safeEgress).toBe(true)
  expect(retry.idempotencyKey).toBe(first.idempotencyKey)
  expect(accepted.size).toBe(1)
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: sessionKeys.detail('s1'),
  })
  expect(sent).toHaveBeenCalledWith('s1')
})

it('sends true when the requirement arrives while the session is being created', async () => {
  let releaseCreate: () => void = () => {}
  const deferredCreate = new Promise<void>((resolve) => {
    releaseCreate = resolve
  })
  const sent = setup('mtr_1', false, {
    requireSafeEgress: false,
    deferCreateSession: deferredCreate,
  })
  const toggle = await screen.findByRole('button', { name: 'Safe' })
  await waitFor(() => expect(toggle.hasAttribute('disabled')).toBe(false))
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-pressed')).toBe('false')
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
    target: { value: 'Summarise the supplier dispute' },
  })
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(calls).toHaveLength(1))
  setRequirement(true)
  await screen.findByText(/Required by your organisation/)
  releaseCreate()
  await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
  expect(calls[1]?.body).toMatchObject({
    kind: 'follow_up',
    safeEgress: true,
    text: 'Summarise the supplier dispute',
  })
})

it('removes Safe in research chats once Send is ready, states the text is sent as written and omits the safe flag', async () => {
  const sent = setup()
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
    target: { value: 'Explain negligence' },
  })
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  expect(screen.queryByRole('button', { name: /Safe/ })).toBeNull()
  const line = screen.getByText('Your message is sent to the model as written.')
  expect(
    screen
      .getByRole('textbox', { name: 'Message' })
      .getAttribute('aria-describedby'),
  ).toBe(line.id)
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
  expect(calls[1]?.body).not.toHaveProperty('safeEgress')
})

it('omits the safe flag from follow-up messages in a research conversation', async () => {
  const sent = setup(null, false, { session: researchSession })
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
    target: { value: 'Continue the question' },
  })
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  expect(screen.queryByRole('button', { name: /Safe/ })).toBeNull()
  expect(
    screen.getByText('Your message is sent to the model as written.'),
  ).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
  expect(calls).toHaveLength(1)
  expect(calls[0]?.body).not.toHaveProperty('safeEgress')
})

it('treats a matterless session under a matter route as research and omits the safe flag', async () => {
  const sent = setup('mtr_1', false, {
    session: researchSession,
    requireSafeEgress: true,
  })
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
    target: { value: 'Continue the question' },
  })
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  expect(screen.queryByRole('button', { name: /Safe/ })).toBeNull()
  expect(
    screen.getByText('Your message is sent to the model as written.'),
  ).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
  expect(calls).toHaveLength(1)
  expect(calls[0]?.body).not.toHaveProperty('safeEgress')
})

it('lets a keyboard user reach Safe, hear its description and toggle it with Enter and Space', async () => {
  setup('mtr_1', false, { requireSafeEgress: false })
  const toggle = await screen.findByRole('button', { name: 'Safe' })
  await waitFor(() => expect(toggle.hasAttribute('disabled')).toBe(false))
  const user = userEvent.setup()
  toggle.focus()
  expect(document.activeElement).toBe(toggle)
  expect(toggle.tabIndex).toBe(0)
  const description = screen.getByText(/Hides this matter's name/)
  expect(toggle.getAttribute('aria-describedby')).toBe(description.id)
  await user.keyboard('{Enter}')
  expect(toggle.getAttribute('aria-pressed')).toBe('false')
  expect(
    screen.getByText('What you type is sent to the model as written.'),
  ).toBeTruthy()
  await user.keyboard(' ')
  expect(toggle.getAttribute('aria-pressed')).toBe('true')
  expect(
    screen.getByText(
      'Hides this matter\'s name, client reference and document names when it recognises them. Misspellings, nicknames, initials, parts of a document\'s name and general names like "Lease" may still be sent.',
    ),
  ).toBeTruthy()
})

it('shows a Local badge for Ollama models in the model picker', async () => {
  models = [localLlama, sonnet]
  setup()
  const trigger = await screen.findByRole('button', {
    name: /Sonnet 5\.5/,
  })
  fireEvent.click(trigger)
  const option = await screen.findByRole('radio', { name: /Llama 3\.3 70B/ })
  expect(within(option).getByText('Local')).toBeTruthy()
  fireEvent.click(option)
  const updated = await screen.findByRole('button', {
    name: /Llama 3\.3 70B/,
  })
  expect(within(updated).getByText('Local')).toBeTruthy()
})
