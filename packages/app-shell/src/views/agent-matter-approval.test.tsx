import '@obiter/test-dom'
import { afterEach, describe, expect, it, mock, spyOn } from 'bun:test'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import type { z } from 'zod'
import {
  agentApprovalDecisionRequestSchema,
  agentSessionRunSchema,
  type AgentApprovalDetailResponse,
  type MeResponse,
} from '@obiter/contracts'

type AgentApprovalDecisionRequest = z.infer<
  typeof agentApprovalDecisionRequestSchema
>
import { runBase } from '@obiter/contracts/agent-session-test-fixtures'
import { AgentTurn } from './agent-turn'

const runId = 'run_1'
const approvalId = 'apr_01'
const payloadSha256 = 'a'.repeat(64)
const pastExpiry = '2025-01-01T00:00:00.000Z'
const futureExpiry = () => new Date(Date.now() + 15 * 60_000).toISOString()
const uuid = expect.stringMatching(
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu,
)

const me: MeResponse = {
  user: {
    id: 'user_1',
    email: 'lawyer@example.test',
    name: 'Synthetic Lawyer',
    role: 'owner',
  },
  organisation: {
    id: 'org_1',
    name: 'Synthetic Chambers',
    plan: 'private_beta',
  },
}

function createMatterApproval(): AgentApprovalDetailResponse {
  return {
    approval: {
      id: approvalId,
      runId,
      status: 'pending',
      payloadSha256,
      expiresAt: futureExpiry(),
      action: {
        kind: 'create_matter',
        matter: {
          name: 'Synthetic lease dispute',
          clientReference: 'SYN-1',
          description: null,
          primaryJurisdiction: 'England and Wales',
          legalDomains: ['Property'],
        },
      },
      result: null,
    },
  }
}

function chronologyApproval(): AgentApprovalDetailResponse {
  return {
    approval: {
      id: approvalId,
      runId,
      status: 'pending',
      payloadSha256,
      expiresAt: futureExpiry(),
      action: {
        kind: 'add_chronology_events',
        matterId: 'mtr_1',
        matterName: 'Synthetic lease dispute',
        events: [
          {
            eventDate: '2025-03-01',
            datePrecision: 'exact',
            category: 'event',
            title: 'Synthetic letter sent',
            summary: 'Synthetic summary',
            uncertain: false,
            sourceDocumentId: 'doc_1',
            sourceVersionId: 'ver_1',
            sourceExcerpt: 'Synthetic letter, page 1',
          },
          {
            eventDate: '2025-04',
            datePrecision: 'month',
            category: 'hearing',
            title: 'Synthetic hearing',
            uncertain: false,
            sourceDocumentId: null,
            sourceVersionId: null,
          },
        ],
      },
      result: null,
    },
  }
}

function sourcesApproval(): AgentApprovalDetailResponse {
  return {
    approval: {
      id: approvalId,
      runId,
      status: 'pending',
      payloadSha256,
      expiresAt: futureExpiry(),
      action: {
        kind: 'save_sources',
        matterId: 'mtr_1',
        matterName: 'Synthetic lease dispute',
        sources: [
          {
            kind: 'judgment',
            sourceId: 'matter-action-held',
            title: 'Synthetic v Example',
            citation: '[2026] UKSC 901',
            sourceUrl: 'https://example.test/judgment',
          },
          {
            kind: 'legislation',
            sourceId: 'ukpga/2087/16/section/4',
            title: 'Synthetic Matters Act 2087',
            citation: 's. 4',
            sourceUrl: 'https://example.test/act',
          },
        ],
      },
      result: null,
    },
  }
}

function settledApproval(
  source: AgentApprovalDetailResponse,
  status: 'approved' | 'rejected',
): AgentApprovalDetailResponse {
  return {
    approval: {
      ...source.approval,
      status,
      action: null,
      expiresAt: null,
      result:
        status === 'approved'
          ? { matterId: 'mtr_created', recordIds: ['mtr_created'] }
          : null,
    },
  }
}

function waitingRun(approval: AgentApprovalDetailResponse['approval']) {
  return agentSessionRunSchema.parse({
    ...runBase,
    id: runId,
    sessionId: 'session_1',
    createdBy: 'user_1',
    goal: 'Create a matter and record the key dates from the lease.',
    status: 'waiting_for_approval',
    stopReason: null,
    startedAt: runBase.createdAt,
    finishedAt: null,
    pendingApproval: {
      id: approval.id,
      kind: 'document_creation',
      payloadSha256: approval.payloadSha256,
      baseVersionId: null,
      expiresAt: approval.expiresAt ?? futureExpiry(),
    },
  })
}

function setupApproval({
  approval,
  currentMe = me,
  onApproval,
  onDecision,
}: {
  approval: AgentApprovalDetailResponse
  currentMe?: MeResponse
  onApproval?: () => Response | Promise<Response>
  onDecision?: (
    body: AgentApprovalDecisionRequest,
  ) => Response | Promise<Response>
}) {
  const requests: Array<{ url: string; method: string }> = []
  const decisionBodies: AgentApprovalDecisionRequest[] = []
  let currentApproval = approval
  const fetchMock = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (
        input: Parameters<typeof fetch>[0],
        init?: Parameters<typeof fetch>[1],
      ) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        requests.push({ url, method })
        const approvalPath = `/api/agent-runs/${runId}/approvals/${approvalId}`
        if (method === 'POST' && url.endsWith(`${approvalPath}/decision`)) {
          const body = agentApprovalDecisionRequestSchema.parse(
            JSON.parse(String(init?.body)),
          )
          decisionBodies.push(body)
          if (onDecision) return onDecision(body)
          const status = body.decision === 'approve' ? 'approved' : 'rejected'
          currentApproval = settledApproval(approval, status)
          return Response.json({ approvalId, status })
        }
        if (method === 'GET' && url.endsWith(approvalPath)) {
          if (onApproval) return onApproval()
          return Response.json(currentApproval)
        }
        throw new Error(`Unexpected request ${method} ${url}`)
      },
      { preconnect: globalThis.fetch.preconnect },
    ),
  )
  const run = waitingRun(approval.approval)
  const root = createRootRoute()
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: '/',
        component: () => <AgentTurn run={run} sessionId="session_1" />,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  queryClient.setQueryData<MeResponse>(['current-user'], currentMe)
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return {
    fetchMock,
    requests,
    decisionBodies,
    setApproval: (next: AgentApprovalDetailResponse) => {
      currentApproval = next
    },
  }
}

afterEach(() => {
  cleanup()
  mock.restore()
})

describe('matter work approval card', () => {
  it('shows the matter creation proposal returned by the API before anything is written', async () => {
    const approval = createMatterApproval()
    const { requests } = setupApproval({ approval })

    expect(
      await screen.findByRole('heading', { name: 'Create matter' }),
    ).toBeTruthy()
    expect(screen.getByText('Awaiting approval')).toBeTruthy()
    expect(screen.getByText('Synthetic lease dispute')).toBeTruthy()
    expect(screen.getByText('SYN-1')).toBeTruthy()
    expect(screen.getByText('England and Wales')).toBeTruthy()
    expect(screen.getByText('Property')).toBeTruthy()
    expect(
      screen.getByText('Nothing is created until you approve.'),
    ).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Approve' }).hasAttribute('disabled'),
    ).toBe(false)
    expect(
      screen.getByRole('button', { name: 'Decline' }).hasAttribute('disabled'),
    ).toBe(false)
    expect(requests).toEqual([
      {
        url: `/api/agent-runs/${runId}/approvals/${approvalId}`,
        method: 'GET',
      },
    ])
  })

  it('lists chronology events with dates, categories and source documents before writing', async () => {
    setupApproval({ approval: chronologyApproval() })

    expect(
      await screen.findByRole('heading', { name: 'Add chronology events' }),
    ).toBeTruthy()
    expect(screen.getByText('1 Mar 2025')).toBeTruthy()
    expect(screen.getByText('Event')).toBeTruthy()
    expect(screen.getByText('Synthetic letter sent')).toBeTruthy()
    expect(screen.getByText('Synthetic summary')).toBeTruthy()
    expect(screen.getByText('“Synthetic letter, page 1”')).toBeTruthy()
    expect(screen.getByText('Apr 2025')).toBeTruthy()
    expect(screen.getByText('Month only')).toBeTruthy()
    expect(screen.getByText('Hearing')).toBeTruthy()
    expect(screen.getByText('Synthetic hearing')).toBeTruthy()
    expect(
      screen
        .getByRole('link', { name: 'View source document' })
        .getAttribute('href'),
    ).toBe('/matters/mtr_1/documents/doc_1')
    expect(screen.getByText('Nothing is added until you approve.')).toBeTruthy()
    const list = screen.getByText('Synthetic letter sent').closest('ul')
    expect(list?.className).toContain('border-t')
    expect(list?.className).not.toContain('border-y')
    const first = screen.getByText('Synthetic letter sent').closest('li')
    const last = screen.getByText('Synthetic hearing').closest('li')
    expect(first?.className).not.toContain('first:pt-0')
    expect(last?.className).not.toContain('last:pb-0')
    expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Decline' })).toBeTruthy()
  })

  it('lists judgments and legislation to save with their citations before writing', async () => {
    setupApproval({ approval: sourcesApproval() })

    expect(
      await screen.findByRole('heading', { name: 'Save sources' }),
    ).toBeTruthy()
    expect(screen.getByText('Judgment')).toBeTruthy()
    expect(screen.getByText('Legislation')).toBeTruthy()
    expect(screen.getByText('[2026] UKSC 901')).toBeTruthy()
    expect(screen.getByText('s. 4')).toBeTruthy()
    expect(
      screen
        .getByRole('link', { name: 'Synthetic v Example' })
        .getAttribute('href'),
    ).toBe('/cases/matter-action-held')
    expect(
      screen
        .getByRole('link', { name: 'Synthetic Matters Act 2087' })
        .getAttribute('href'),
    ).toBe('/ln/ukpga/2087/16/section/4')
    expect(screen.getByText('Nothing is saved until you approve.')).toBeTruthy()
    const list = screen.getByText('Synthetic v Example').closest('ul')
    expect(list?.className).toContain('border-t')
    expect(list?.className).not.toContain('border-y')
    const first = screen.getByText('Synthetic v Example').closest('li')
    const last = screen.getByText('Synthetic Matters Act 2087').closest('li')
    expect(first?.className).not.toContain('first:pt-0')
    expect(last?.className).not.toContain('last:pb-0')
    expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Decline' })).toBeTruthy()
  })

  it('posts the exact approval payload and shows the approved state', async () => {
    const approval = createMatterApproval()
    const { decisionBodies } = setupApproval({ approval })

    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(decisionBodies).toHaveLength(1))
    expect(decisionBodies).toEqual([
      {
        decision: 'approve',
        idempotencyKey: uuid,
        expectedPayloadSha256: payloadSha256,
      },
    ])
    expect(
      await screen.findByText(
        'You approved this proposal. The matter work has been applied.',
      ),
    ).toBeTruthy()
    expect(screen.getByText('Approved')).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'Open matter' }).getAttribute('href'),
    ).toBe('/matters/mtr_created')
    expect(screen.queryByText('mtr_created')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Decline' })).toBeNull()
  })

  it('posts the exact decline payload and shows the declined state', async () => {
    const approval = createMatterApproval()
    const { decisionBodies } = setupApproval({ approval })

    fireEvent.click(await screen.findByRole('button', { name: 'Decline' }))
    await waitFor(() => expect(decisionBodies).toHaveLength(1))
    expect(decisionBodies).toEqual([
      {
        decision: 'reject',
        idempotencyKey: uuid,
        expectedPayloadSha256: payloadSha256,
      },
    ])
    expect(
      await screen.findByText(
        'You declined this proposal. Nothing was written to the matter.',
      ),
    ).toBeTruthy()
    expect(screen.getByText('Declined')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Open matter' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Decline' })).toBeNull()
  })

  it('disables both actions and shows a loading state while a decision is submitted', async () => {
    let resolveDecision: (response: Response) => void = () => {}
    const gate = new Promise<Response>((resolve) => {
      resolveDecision = resolve
    })
    const approval = createMatterApproval()
    const { setApproval } = setupApproval({
      approval,
      onDecision: () => gate,
    })

    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }))
    await waitFor(() =>
      expect(
        screen
          .getByRole('button', { name: 'Approve' })
          .getAttribute('aria-busy'),
      ).toBe('true'),
    )
    expect(
      screen.getByRole('button', { name: 'Decline' }).hasAttribute('disabled'),
    ).toBe(true)
    setApproval(settledApproval(approval, 'approved'))
    resolveDecision(Response.json({ approvalId, status: 'approved' }))
    expect(
      await screen.findByText(
        'You approved this proposal. The matter work has been applied.',
      ),
    ).toBeTruthy()
  })

  it('hides approval actions from someone who did not start the turn', async () => {
    const { fetchMock } = setupApproval({
      approval: createMatterApproval(),
      currentMe: { ...me, user: { ...me.user, id: 'user_2' } },
    })

    expect(
      await screen.findByText(
        /Only the person who started this turn can review and approve this proposal/,
      ),
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Decline' })).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('shows an expired proposal without approval actions', async () => {
    const approval = createMatterApproval()
    approval.approval.status = 'expired'
    approval.approval.action = null
    approval.approval.expiresAt = pastExpiry
    setupApproval({ approval })

    expect(
      await screen.findByText(
        'This proposal expired before it was decided. Nothing was written to the matter.',
      ),
    ).toBeTruthy()
    expect(screen.getByText('Expired')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Decline' })).toBeNull()
  })

  it('treats a pending response whose expiry has passed as expired', async () => {
    const approval = createMatterApproval()
    approval.approval.expiresAt = pastExpiry
    setupApproval({ approval })

    expect(
      await screen.findByText(
        'This proposal expired before it was decided. Nothing was written to the matter.',
      ),
    ).toBeTruthy()
    expect(screen.getByText('Expired')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
  })

  it('shows an already approved proposal with a link to the matter and no raw id', async () => {
    setupApproval({
      approval: settledApproval(createMatterApproval(), 'approved'),
    })

    expect(
      await screen.findByText(
        'You approved this proposal. The matter work has been applied.',
      ),
    ).toBeTruthy()
    expect(screen.getByText('Approved')).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'Open matter' }).getAttribute('href'),
    ).toBe('/matters/mtr_created')
    expect(screen.queryByText('mtr_created')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Decline' })).toBeNull()
  })

  it('explains when an approved response carries no matter link', async () => {
    const approval = settledApproval(createMatterApproval(), 'approved')
    approval.approval.result = null
    setupApproval({ approval })

    expect(
      await screen.findByText(
        'This proposal was approved, but the response did not include a matter link.',
      ),
    ).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Open matter' })).toBeNull()
  })

  it('expires a pending proposal in place once its expiry passes without reloading', async () => {
    const approval = createMatterApproval()
    approval.approval.expiresAt = new Date(Date.now() + 400).toISOString()
    const { requests } = setupApproval({ approval })

    expect(await screen.findByRole('button', { name: 'Approve' })).toBeTruthy()
    expect(
      await screen.findByText(
        'This proposal expired before it was decided. Nothing was written to the matter.',
        {},
        { timeout: 2000 },
      ),
    ).toBeTruthy()
    expect(screen.getByText('Expired')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Decline' })).toBeNull()
    expect(requests).toHaveLength(1)
  })

  it('shows the decision error and keeps the proposal available to decide again', async () => {
    const approval = createMatterApproval()
    setupApproval({
      approval,
      onDecision: () =>
        Response.json(
          {
            error: {
              code: 'approval_stale',
              message:
                'This proposal can no longer be decided. Nothing was written by this request.',
              requestId: 'req_test',
            },
          },
          { status: 409 },
        ),
    })

    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(
      screen.getByText(
        'This proposal can no longer be decided. Nothing was written by this request.',
      ),
    ).toBeTruthy()
    await waitFor(() =>
      expect(
        screen
          .getByRole('button', { name: 'Approve' })
          .hasAttribute('disabled'),
      ).toBe(false),
    )
  })

  it('shows a proposal load error with a retry action', async () => {
    setupApproval({
      approval: createMatterApproval(),
      onApproval: () =>
        Response.json(
          {
            error: {
              code: 'storage_unavailable',
              message: 'The proposal could not be loaded.',
              requestId: 'req_test',
            },
          },
          { status: 500 },
        ),
    })

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText('The proposal could not be loaded.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })
})
