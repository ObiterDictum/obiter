import '@obiter/test-dom'
import { afterEach, expect, it } from 'bun:test'
import { cleanup, render, screen } from '@testing-library/react'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { agentSessionRunSchema } from '@obiter/contracts'
import { AgentTurn } from './agent-turn'

const timestamp = '2026-11-04T09:30:00.000Z'
const run = agentSessionRunSchema.parse({
  id: 'run_1',
  organisationId: 'org_1',
  matterId: null,
  createdBy: 'user_1',
  goal: 'Summarise the relevant rule.',
  context: { documentId: null, versionId: null },
  matterText: { allowed: false, sent: false },
  toolAllowList: ['search_law'],
  versions: {
    agent: 'agent-v2',
    prompt: 'prompt-v2',
    toolRegistry: 'tools-v2',
    trace: 'trace-v2',
    rateCard: 'rates-v2',
    model: {
      provider: 'obiter_eu',
      modelId: 'managed-small',
      snapshot: 'managed-small-1',
    },
  },
  budget: {
    currency: 'USD',
    tokenCap: 10000,
    costCapMicros: 5000,
    tokensReserved: 0,
    tokensUsed: 500,
    costReservedMicros: 0,
    costUsedMicros: 200,
  },
  stepCount: 2,
  sourcesRead: 1,
  createdAt: timestamp,
  startedAt: timestamp,
  finishedAt: timestamp,
  sessionId: 'session_1',
  mode: 'supervised',
  status: 'completed',
  stopReason: 'completed',
  deliverables: [
    {
      kind: 'prose',
      claims: [
        {
          kind: 'quoted',
          claimId: 'claim_support',
          text: 'The authority says the rule applies.',
          check: { deterministic: 'passed', model: null },
          evidenceId: 'case-1:p:2',
          quote: 'the rule applies',
        },
        {
          kind: 'inference',
          claimId: 'claim_inference',
          text: 'The clause is unlikely to be effective.',
          check: {
            deterministic: 'passed',
            model: { verdict: 'supported', checkerModel: 'checker-small' },
          },
          restsOn: ['claim_support'],
        },
      ],
    },
  ],
  evidence: [
    {
      kind: 'case_law_paragraph',
      evidenceId: 'case-1:p:2',
      authorityId: 'case-1',
      title: 'A v B',
      neutralCitation: '[2024] UKSC 1',
      paragraphNumber: 2,
      court: 'UKSC',
      decisionDate: '2024-01-31',
      speaker: null,
      passageType: 'reasoning',
      treatmentStatus: 'not_checked',
      treatmentNote: null,
    },
  ],
})

afterEach(cleanup)

it('labels inference as analysis and names the model behind a model check', async () => {
  const root = createRootRoute()
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: '/',
        component: () => <AgentTurn run={run} />,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Analysis:')).toBeTruthy()
  expect(
    screen.getByText('Model check (checker-small): supported'),
  ).toBeTruthy()
  expect(screen.queryByText(/verified/i)).toBeNull()
})
