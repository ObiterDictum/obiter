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
} from '@obiter/contracts/agent-session-test-fixtures'
import { AgentTurn } from './agent-turn'

const generalExplanationLabel =
  'General explanation, not checked against a source'
const insufficientEvidenceNote =
  'We searched but found nothing that supports an answer.'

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
  it('marks the label on every labelled paragraph and keeps it in the copied text', async () => {
    const text = `${generalExplanationLabel}: Borrowed things are returned.\n\n${generalExplanationLabel}: Ask first.`
    renderRun(
      completedRun({
        deliverables: [{ kind: 'prose', claims: [framingClaim({ text })] }],
        evidence: [],
      }),
    )
    const labels = await screen.findAllByText(generalExplanationLabel)
    expect(labels).toHaveLength(2)
    expect(labels[0]?.closest('p')?.textContent).toBe(text)
  })

  it('keeps the label on a general passage beside sourced claims', async () => {
    const generalText = `${generalExplanationLabel}: Ask first before relying on an unwritten term.`
    renderRun(
      completedRun({
        deliverables: [
          {
            kind: 'prose',
            claims: [
              quotedClaim({ claimId: 'sourced' }),
              framingClaim({ claimId: 'general', text: generalText }),
            ],
          },
        ],
        evidence: [evidence],
      }),
    )
    expect(await screen.findByText('supported finding')).toBeTruthy()
    const labels = screen.getAllByText(generalExplanationLabel)
    expect(labels).toHaveLength(1)
    expect(labels[0]?.closest('p')?.textContent).toBe(generalText)
    expect(screen.queryByText(insufficientEvidenceNote)).toBeNull()
  })
})
