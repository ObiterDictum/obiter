import '@obiter/test-dom'
import { afterEach, expect, it, mock, spyOn } from 'bun:test'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { AgentSession } from '@obiter/contracts'
import { AgentComposer } from './agent-composer'
import { conversationTitle } from '../agent-sessions'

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
function setup(
  matterId: string | null = null,
  live = false,
  options: {
    requireSafeEgress?: boolean | 'missing'
    session?: AgentSession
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
        if (url.endsWith('/api/me'))
          return Response.json({
            user: {
              id: 'usr_1',
              email: 'lawyer@example.test',
              name: 'A. Lawyer',
              role: 'member',
            },
            organisation:
              sessionMatterId === null
                ? null
                : { id: 'org_1', name: 'Example LLP', plan: 'private_beta' },
          })
        if (url.endsWith('/api/organisations/org_1/agent-settings'))
          return Response.json({
            matterTextToModel: false,
            model: null,
            keyLastFour: null,
            keySetAt: null,
            ...(typeof requireSafeEgress === 'boolean'
              ? { requireSafeEgress }
              : {}),
          })
        calls.push({
          url,
          body: init?.body ? JSON.parse(String(init.body)) : null,
        })
        if (url.endsWith('/turns'))
          return Response.json(
            conflict
              ? {
                  error: {
                    code: 'conflict',
                    message: 'Busy',
                    requestId: 'req_test',
                  },
                }
              : { run: {} },
            { status: conflict ? 409 : 202 },
          )
        return Response.json({ session: { id: 's1' } })
      },
      { preconnect: globalThis.fetch.preconnect },
    ),
  )
  const sent = mock()
  render(
    <QueryClientProvider client={new QueryClient()}>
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

it('describes the Safe on and off states in visible text and sends the chosen state', async () => {
  const sent = setup('mtr_1')
  const toggle = await screen.findByRole('button', { name: 'Safe' })
  await waitFor(() => expect(toggle.hasAttribute('disabled')).toBe(false))
  expect(toggle.getAttribute('aria-pressed')).toBe('true')
  const onDescription = screen.getByText(
    "Hides this matter's name, client reference and document names in what you type. Anything else you type is sent as written.",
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
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
  expect(calls[1]?.body).toMatchObject({
    kind: 'follow_up',
    safeEgress: false,
    text: 'Summarise the supplier dispute',
  })
})

it('defaults Safe to on inside a matter and sends the safe flag', async () => {
  const sent = setup('mtr_1')
  const toggle = await screen.findByRole('button', { name: 'Safe' })
  await waitFor(() => expect(toggle.hasAttribute('disabled')).toBe(false))
  expect(toggle.getAttribute('aria-pressed')).toBe('true')
  expect(
    screen.getByText(
      "Hides this matter's name, client reference and document names in what you type. Anything else you type is sent as written.",
    ),
  ).toBeTruthy()
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
    target: { value: 'Summarise the supplier dispute' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
  expect(calls[1]?.body).toMatchObject({
    kind: 'follow_up',
    safeEgress: true,
    text: 'Summarise the supplier dispute',
  })
})

it('treats a missing or false organisation Safe requirement as unlocked', async () => {
  for (const requireSafeEgress of ['missing', false] as const) {
    setup('mtr_1', false, { requireSafeEgress })
    const toggle = await screen.findByRole('button', { name: 'Safe' })
    await waitFor(() => expect(toggle.hasAttribute('disabled')).toBe(false))
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect(
      screen.getByText(
        "Hides this matter's name, client reference and document names in what you type. Anything else you type is sent as written.",
      ),
    ).toBeTruthy()
    expect(screen.queryByText(/Required by your organisation/)).toBeNull()
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    expect(
      screen.getByText('What you type is sent to the model as written.'),
    ).toBeTruthy()
    cleanup()
    mock.restore()
  }
})

it('locks Safe on when the organisation requires it and sends it', async () => {
  const sent = setup('mtr_1', false, { requireSafeEgress: true })
  const toggle = await screen.findByRole('button', { name: 'Safe' })
  await screen.findByText(/Required by your organisation/)
  expect(toggle.getAttribute('aria-pressed')).toBe('true')
  expect(toggle.getAttribute('aria-disabled')).toBe('true')
  expect(toggle.hasAttribute('disabled')).toBe(false)
  expect(
    screen.getByText(
      "Required by your organisation. Hides this matter's name, client reference and document names in what you type. Anything else you type is sent as written.",
    ),
  ).toBeTruthy()
  toggle.focus()
  expect(document.activeElement).toBe(toggle)
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-pressed')).toBe('true')
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
    target: { value: 'Summarise the supplier dispute' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
  expect(calls[1]?.body).toMatchObject({
    kind: 'follow_up',
    safeEgress: true,
    text: 'Summarise the supplier dispute',
  })
})

it('removes Safe in research chats, states the text is sent as written and omits the safe flag', async () => {
  const sent = setup()
  expect(screen.queryByRole('button', { name: /Safe/ })).toBeNull()
  const line = screen.getByText('Your message is sent to the model as written.')
  expect(
    screen
      .getByRole('textbox', { name: 'Message' })
      .getAttribute('aria-describedby'),
  ).toBe(line.id)
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
    target: { value: 'Explain negligence' },
  })
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
  expect(calls[1]?.body).not.toHaveProperty('safeEgress')
})

it('omits the safe flag from follow-up messages in a research conversation', async () => {
  const sent = setup(null, false, { session: researchSession })
  expect(screen.queryByRole('button', { name: /Safe/ })).toBeNull()
  expect(
    screen.getByText('Your message is sent to the model as written.'),
  ).toBeTruthy()
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
    target: { value: 'Continue the question' },
  })
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
  expect(calls).toHaveLength(1)
  expect(calls[0]?.body).not.toHaveProperty('safeEgress')
})

it('treats a matterless session continued from a shared answer as research and omits the safe flag', async () => {
  const sent = setup('mtr_1', false, {
    session: researchSession,
    requireSafeEgress: true,
  })
  expect(screen.queryByRole('button', { name: /Safe/ })).toBeNull()
  expect(
    screen.getByText('Your message is sent to the model as written.'),
  ).toBeTruthy()
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
    target: { value: 'Continue the shared answer' },
  })
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(false),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(sent).toHaveBeenCalledWith('s1'))
  expect(calls).toHaveLength(1)
  expect(calls[0]?.body).not.toHaveProperty('safeEgress')
})

it('lets a keyboard user reach Safe, hear its description and toggle it', async () => {
  setup('mtr_1')
  const toggle = await screen.findByRole('button', { name: 'Safe' })
  await waitFor(() => expect(toggle.hasAttribute('disabled')).toBe(false))
  toggle.focus()
  expect(document.activeElement).toBe(toggle)
  expect(toggle.tabIndex).toBe(0)
  const description = screen.getByText(/Hides this matter's name/)
  expect(toggle.getAttribute('aria-describedby')).toBe(description.id)
  fireEvent.keyDown(toggle, { key: 'Enter', code: 'Enter' })
  fireEvent.keyUp(toggle, { key: 'Enter', code: 'Enter' })
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-pressed')).toBe('false')
  expect(
    screen.getByText('What you type is sent to the model as written.'),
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
