import '@obiter/test-dom'
import { afterEach, describe, expect, it, mock, spyOn } from 'bun:test'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { agentSessionRunSchema } from '@obiter/contracts'
import {
  completedRun,
  evidence,
  quotedClaim,
  runBase,
  searchRecord,
} from '@obiter/contracts/agent-session-test-fixtures'
import { AgentTurn } from './agent-turn'
import { personalStoreQueryOptions } from '../personal-store/device-store'
import { memoryPersonalStore } from '../personal-store/personal-store-test-support'
import type { PersonalStore } from '../personal-store/store'

function renderRun(run: Record<string, unknown>, store?: PersonalStore) {
  const parsed = agentSessionRunSchema.parse(run)
  const root = createRootRoute()
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: '/',
        component: () => <AgentTurn run={parsed} />,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  if (store) queryClient.setQueryData(personalStoreQueryOptions.queryKey, store)
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return parsed
}

afterEach(cleanup)

describe('successful outcomes', () => {
  it('treats insufficient evidence as a successful outcome with the searches shown', async () => {
    renderRun(
      completedRun({
        stopReason: 'insufficient_evidence',
        deliverables: [
          {
            ...searchRecord,
            searches: [
              { ...searchRecord.searches[0], failed: true, hitCount: 0 },
            ],
          },
        ],
        evidence: [],
      }),
    )
    expect(
      await screen.findByText('Not enough evidence for an answer'),
    ).toBeTruthy()
    expect(screen.getByText('Searched')).toBeTruthy()
    expect(screen.getByText('negligence exclusion')).toBeTruthy()
    expect(screen.getByText('0 hits')).toBeTruthy()
    expect(screen.getByText('Search failed')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('lists claims removed during checking with a reason in words', async () => {
    renderRun(
      completedRun({
        deliverables: [
          { kind: 'prose', claims: [quotedClaim()] },
          {
            kind: 'removed_claims',
            items: [
              { text: 'An unsupported sentence.', reason: 'unsupported' },
              { text: 'A contradicted sentence.', reason: 'contradicted' },
              {
                text: 'A dependent sentence.',
                reason: 'depends_on_removed',
              },
            ],
          },
        ],
        evidence: [evidence],
      }),
    )
    expect(await screen.findByText('Removed during checking (3)')).toBeTruthy()
    expect(screen.getByText('An unsupported sentence.')).toBeTruthy()
    expect(screen.getByText('No source supported it.')).toBeTruthy()
    expect(screen.getByText('A source contradicted it.')).toBeTruthy()
    expect(
      screen.getByText('It depended on a claim that was removed.'),
    ).toBeTruthy()
  })

  it('gives an actionable message when a turn hits its limit', async () => {
    renderRun({
      ...runBase,
      status: 'failed',
      stopReason: 'limit_exceeded',
      message: 'Token cap reached.',
    })
    expect(
      await screen.findByText(
        'This turn reached its limit before it finished. Ask a narrower question, or start a new turn.',
      ),
    ).toBeTruthy()
  })

  it('gives an actionable message when the provider quota is exhausted', async () => {
    renderRun({
      ...runBase,
      status: 'failed',
      stopReason: 'provider_quota_exhausted',
      message: 'Quota exhausted.',
    })
    expect(
      await screen.findByText(
        "The model provider's quota is exhausted. Check the provider account or key in Settings, then try again.",
      ),
    ).toBeTruthy()
  })
})

describe('answer actions', () => {
  afterEach(() => {
    mock.restore()
  })

  it('accepts an answer into the personal store without a network call', async () => {
    const fetchSpy = spyOn(globalThis, 'fetch')
    const store = memoryPersonalStore()
    renderRun(completedRun(), store)
    fireEvent.click(await screen.findByRole('button', { name: 'Accept' }))
    expect(screen.getByText('Accepted on this device.')).toBeTruthy()
    expect(store.answerAction('run_1')?.action).toBe('accepted')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('keeps an edited answer in the personal store beside the edit action', async () => {
    const fetchSpy = spyOn(globalThis, 'fetch')
    const store = memoryPersonalStore()
    renderRun(completedRun(), store)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    fireEvent.change(screen.getByLabelText('Answer text'), {
      target: { value: 'A locally edited answer.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save edit' }))
    expect(screen.getByText('Edited on this device.')).toBeTruthy()
    expect(screen.getByText('A locally edited answer.')).toBeTruthy()
    expect(store.answerAction('run_1')).toMatchObject({
      action: 'edited',
      editText: 'A locally edited answer.',
    })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('rejects an answer into the personal store without a network call', async () => {
    const fetchSpy = spyOn(globalThis, 'fetch')
    const store = memoryPersonalStore()
    renderRun(completedRun(), store)
    fireEvent.click(await screen.findByRole('button', { name: 'Reject' }))
    expect(screen.getByText('Rejected on this device.')).toBeTruthy()
    expect(store.answerAction('run_1')?.action).toBe('rejected')
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
