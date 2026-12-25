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
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import type {
  AgentModelsResponse,
  AgentRun,
  AgentRunDetailResponse,
} from '@obiter/contracts'
import { AgentTab } from './agent-panel'
import { isRunStreamConnected } from './agent-presence'
import { resetSharedRunStreams } from './agent-stream-reset'
const baseRun = {
  id: 'arun_1',
  organisationId: 'org_1',
  matterId: 'mtr_1',
  createdBy: 'usr_1',
  goal: 'Is a clause excluding liability for negligence enforceable?',
  context: { documentId: null, versionId: null },
  matterText: { allowed: false, sent: false },
  toolAllowList: ['search_corpus', 'get_paragraph'],
  versions: {
    agent: 'agent-1',
    prompt: 'prompt-1',
    toolRegistry: 'tools-1',
    trace: 'trace-v1',
    rateCard: 'rates-1',
    model: { provider: 'anthropic', modelId: 'm', snapshot: 'm-1' },
  },
  budget: {
    currency: 'USD',
    tokenCap: 1000,
    costCapMicros: 1000,
    tokensReserved: 0,
    tokensUsed: 10,
    costReservedMicros: 0,
    costUsedMicros: 10,
  },
  stepCount: 2,
  sourcesRead: 1,
  createdAt: '2026-11-03T10:00:00.000Z',
  startedAt: '2026-11-03T10:00:00.000Z',
  finishedAt: '2026-11-03T10:00:12.000Z',
} as const
const completed: AgentRun = {
  ...baseRun,
  toolAllowList: [...baseRun.toolAllowList],
  status: 'completed',
  stopReason: 'completed',
  answer: {
    sentences: [
      {
        text: 'A term excluding liability for negligence causing death is void.',
        evidenceIds: ['uksc-2024-1:judgment_paragraph:14'],
      },
    ],
    evidence: [
      {
        kind: 'corpus_paragraph',
        evidenceId: 'uksc-2024-1:judgment_paragraph:14',
        authorityId: 'uksc-2024-1',
        title: 'Able v Baker',
        neutralCitation: '[2024] UKSC 1',
        paragraphNumber: 14,
      },
    ],
    droppedSentenceCount: 1,
  },
}
const refused: AgentRun = {
  ...baseRun,
  toolAllowList: [...baseRun.toolAllowList],
  status: 'refused',
  stopReason: 'policy_blocked',
  refusal: {
    code: 'policy_blocked',
    ruleId: 'matter-text-not-permitted',
    message:
      'Your organisation does not send matter documents to the model provider.',
    missing: {
      kind: 'setting',
      id: 'agent.matterTextToModel',
      label: 'Send matter documents to the model provider',
    },
  },
}
const running: AgentRun = {
  ...baseRun,
  toolAllowList: [...baseRun.toolAllowList],
  finishedAt: null,
  status: 'running',
  stopReason: null,
}
let activeSession = false
let runs: AgentRun[] = []
let models: AgentModelsResponse['models'] = []
const requests: Array<{ url: string; method: string }> = []
const eventSignals: AbortSignal[] = []
let eventStreamFactory:
  ((attempt: number) => ReadableStream<Uint8Array>) | null = null
function detail(run: AgentRun): AgentRunDetailResponse {
  return { run, steps: [], toolCalls: [], events: [] }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

beforeEach(() => {
  requests.length = 0
  eventSignals.length = 0
  let eventAttempts = 0
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (
        input: Parameters<typeof fetch>[0],
        init?: Parameters<typeof fetch>[1],
      ) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        requests.push({ url, method })
        if (url.endsWith('/api/me')) {
          return json({
            user: {
              id: 'usr_1',
              email: 'a@example.test',
              name: 'A',
              role: 'member',
            },
            organisation: { id: 'org_1', name: 'Org', plan: 'private_beta' },
          })
        }
        if (url.endsWith('/agent-settings')) {
          return json({
            matterTextToModel: false,
            model: null,
            keyLastFour: null,
            keySetAt: null,
          })
        }
        if (url.endsWith('/api/agent/models'))
          return json({
            models,
            default: models[0]?.id ?? null,
            defaultThinking: 'off',
            ...(models.length === 0 ? { reason: 'not_configured' } : {}),
          })
        if (activeSession && url.includes('/api/agent-sessions')) {
          const session = {
            id: 'session1',
            activeRunId: running.id,
            matterId: 'mtr_1',
            updatedAt: running.createdAt,
          }
          return json(
            url.includes('/api/agent-sessions/session1')
              ? { session, runs: [{ ...running, sessionId: session.id }] }
              : { sessions: [session] },
          )
        }
        if (url.includes('/api/agent-sessions')) return json({ sessions: [] })
        if (url.endsWith('/api/matters/mtr_1/agent-runs')) return json({ runs })
        if (url.endsWith('/cancel')) {
          return json({
            run: {
              ...running,
              status: 'cancelled',
              stopReason: 'user_cancelled',
            },
          })
        }
        if (url.includes('/events')) {
          if (init?.signal) eventSignals.push(init.signal)
          eventAttempts += 1
          const stream = eventStreamFactory
            ? eventStreamFactory(eventAttempts)
            : new ReadableStream({
                start(controller) {
                  if (activeSession)
                    controller.enqueue(
                      new TextEncoder().encode(
                        'data: {"type":"draft_text_delta","unverified":true,"text":"Preview only"}\n\n',
                      ),
                    )
                },
              })
          return new Response(stream, {
            headers: { 'Content-Type': 'text/event-stream' },
          })
        }
        const run = runs.find((item) =>
          url.endsWith(`/api/agent-runs/${item.id}`),
        )
        if (run) return json(detail(run))
        if (url.includes('/api/matters/mtr_1')) {
          return json(
            {
              error: {
                code: 'matter_not_found',
                message: 'Matter not found.',
                requestId: 'r',
              },
            },
            404,
          )
        }
        return json(
          {
            error: {
              code: 'document_not_found',
              message: 'Not found.',
              requestId: 'r',
            },
          },
          404,
        )
      },
      { preconnect: globalThis.fetch.preconnect },
    ),
  )
})

afterEach(() => {
  cleanup()
  resetSharedRunStreams()
  mock.restore()
  models = []
  activeSession = false
  eventStreamFactory = null
})

function renderTab(path = '/matters/mtr_1') {
  const rootRoute = createRootRoute()
  const page = () => <AgentTab />
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({
        getParentRoute: () => rootRoute,
        path: '/matters/$matterId',
        component: page,
      }),
      createRoute({
        getParentRoute: () => rootRoute,
        path: '/',
        component: page,
      }),
      createRoute({ getParentRoute: () => rootRoute, path: '/cases/$caseId' }),
      createRoute({ getParentRoute: () => rootRoute, path: '/settings' }),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

describe('agent tab', () => {
  it('renders no agent panel content outside matters', async () => {
    renderTab('/')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('links a refusal for a missing setting to the Agent settings', async () => {
    runs = [refused]
    renderTab()
    fireEvent.click(await screen.findByText(refused.goal))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain(
      'Send matter documents to the model provider',
    )
    expect(
      screen.getByRole('link', { name: 'Settings' }).getAttribute('href'),
    ).toBe('/settings?section=agent')
  })

  it('tells the user when the organisation has no agent model set', async () => {
    renderTab()
    expect(
      await screen.findByText(/No agent model is set for this organisation/),
    ).toBeTruthy()
  })

  it('drops the model setup note once the catalogue offers a model', async () => {
    models = [
      {
        id: 'claude-sonnet-5-5',
        provider: 'anthropic',
        label: 'Claude Sonnet 5.5',
        description: 'Balanced speed and depth for everyday research',
        thinkingLevels: ['off', 'low', 'medium', 'high'],
        defaultThinking: 'medium',
      },
    ]
    renderTab()
    await screen.findByRole('button', { name: 'Sonnet 5.5 · No thinking' })
    expect(
      screen.queryByText(/No agent model is set for this organisation/),
    ).toBeNull()
  })

  it('links every answer pointer to the paragraph it cites', async () => {
    runs = [completed]
    renderTab()
    fireEvent.click(await screen.findByText(completed.goal))
    const pointers = await screen.findAllByRole('link', {
      name: 'Open Able v Baker [2024] UKSC 1, para 14',
    })
    expect(pointers.length).toBe(2)
    expect(pointers[0]?.getAttribute('href')).toBe('/cases/uksc-2024-1#para-14')
    expect(screen.getByText('Worked for 12s · read 1 source')).toBeTruthy()
    expect(screen.getByText(/One sentence was left out/)).toBeTruthy()
  })

  it('cancels a live run through the API', async () => {
    runs = [running]
    renderTab()
    fireEvent.click(await screen.findByText(running.goal))
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel run' }))
    expect(await screen.findByText('You cancelled this run.')).toBeTruthy()
    expect(requests).toContainEqual({
      url: '/api/agent-runs/arun_1/cancel',
      method: 'POST',
    })
  })

  it('offers a Message composer for a new matter conversation', async () => {
    runs = []
    renderTab()
    expect(await screen.findByRole('textbox', { name: 'Message' })).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled'),
    ).toBe(true)
  })
})
it('offers a Heilbron question without law starter prompts in an empty panel', async () => {
  runs = []
  renderTab()
  expect(
    await screen.findByRole('heading', {
      name: 'Ask Heilbron about this matter',
    }),
  ).toBeTruthy()
  expect(await screen.findByRole('textbox', { name: 'Message' })).toBeTruthy()
  expect(screen.queryByText('What are the elements of negligence?')).toBeNull()
  expect(screen.queryByText(/No runs on this matter yet/)).toBeNull()
  expect(screen.getAllByRole('img', { name: 'Heilbron, idle' })).toHaveLength(2)
})

it('shares a single live connection between the matter header and conversation', async () => {
  activeSession = true
  runs = []
  renderTab()
  await screen.findByText('Unverified draft')
  expect(screen.getByText('Preview only')).toBeTruthy()
  expect(isRunStreamConnected(running.id)).toBe(true)
  expect(
    requests.filter((request) => request.url.includes('/events')),
  ).toHaveLength(1)
  cleanup()
  expect(isRunStreamConnected(running.id)).toBe(false)
})

it('deduplicates replayed draft text when the shared stream reconnects', async () => {
  activeSession = true
  runs = []
  const encode = (text: string) =>
    new TextEncoder().encode(
      `data: ${JSON.stringify({ type: 'draft_text_delta', unverified: true, text })}\n\n`,
    )
  eventStreamFactory = (attempt) =>
    new ReadableStream({
      start(controller) {
        if (attempt === 1) {
          controller.enqueue(encode('Preview '))
          controller.enqueue(encode('only'))
          controller.close()
          return
        }
        controller.enqueue(encode('Preview '))
        controller.enqueue(encode('only'))
        controller.enqueue(encode(' updated'))
      },
    })
  renderTab()
  await screen.findByText('Preview only updated')
  expect(screen.queryByText(/Preview onlyPreview/)).toBeNull()
  expect(
    requests.filter((request) => request.url.includes('/events')),
  ).toHaveLength(2)
})

it('aborts and clears the shared stream when switching to a new conversation or resetting on sign-out', async () => {
  activeSession = true
  runs = []
  renderTab()
  await screen.findByText('Preview only')
  expect(isRunStreamConnected(running.id)).toBe(true)
  expect(eventSignals[0]?.aborted).toBe(false)

  fireEvent.click(screen.getByRole('button', { name: 'New conversation' }))
  expect(isRunStreamConnected(running.id)).toBe(false)
  expect(eventSignals[0]?.aborted).toBe(true)
  expect(screen.queryByText('Preview only')).toBeNull()

  cleanup()
  renderTab()
  await screen.findByText('Preview only')
  expect(isRunStreamConnected(running.id)).toBe(true)

  act(() => {
    resetSharedRunStreams()
  })
  expect(isRunStreamConnected(running.id)).toBe(false)
  expect(eventSignals.at(-1)?.aborted).toBe(true)
  expect(screen.queryByText('Preview only')).toBeNull()
})
