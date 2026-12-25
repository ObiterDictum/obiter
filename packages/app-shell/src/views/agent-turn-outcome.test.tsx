import '@obiter/test-dom'
import { afterEach, describe, expect, it } from 'bun:test'
import { cleanup, render, screen } from '@testing-library/react'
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
  framingClaim,
  quotedClaim,
  runBase,
  searchRecord,
} from '@obiter/contracts/agent-session-test-fixtures'
import { AgentTurn } from './agent-turn'

function renderRun(run: Record<string, unknown>) {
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
  render(<RouterProvider router={router} />)
  return parsed
}

afterEach(cleanup)

describe('text without a source', () => {
  const label = 'General explanation, not checked against a source'

  it('marks the label on every labelled paragraph and keeps it in the copied text', async () => {
    const text = `${label}: Borrowed things are returned.\n\n${label}: Ask first.`
    renderRun(
      completedRun({
        deliverables: [{ kind: 'prose', claims: [framingClaim({ text })] }],
        evidence: [],
      }),
    )
    const labels = await screen.findAllByText(label)
    expect(labels).toHaveLength(2)
    expect(labels[0]?.closest('p')?.textContent).toBe(text)
  })

  it('keeps the line breaks of a drafted email', async () => {
    const text = 'Hi Sam,\n\nThank you.\n\nKind regards'
    renderRun(
      completedRun({
        deliverables: [{ kind: 'prose', claims: [framingClaim({ text })] }],
        evidence: [],
      }),
    )
    const email = await screen.findByText(/Hi Sam/u)
    expect(email.textContent).toBe(text)
    expect(email.className).toContain('whitespace-pre-line')
  })
})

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
