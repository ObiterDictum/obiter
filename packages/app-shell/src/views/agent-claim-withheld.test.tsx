import '@obiter/test-dom'
import { afterEach, describe, expect, it } from 'bun:test'
import { cleanup, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { agentSessionRunSchema, type AgentSessionRun } from '@obiter/contracts'
import {
  caseLawEvidence,
  completedRun,
  evidence,
  legislationEvidence,
  paraphraseClaim,
  quotedClaim,
} from '@obiter/contracts/agent-session-test-fixtures'
import {
  restoreCaseLawQuotes,
  stripCaseLawQuotes,
} from '../personal-store/case-law'
import { AgentTurn } from './agent-turn'

const loaded = 'the exclusion is void'
const lost = 'the clause is unfair'

async function storedRun() {
  const run = agentSessionRunSchema.parse(
    completedRun({
      evidence: [evidence, caseLawEvidence, legislationEvidence],
      deliverables: [
        {
          kind: 'prose',
          claims: [
            quotedClaim({
              claimId: 'loaded',
              evidenceId: evidence.evidenceId,
              text: `The court held ${loaded} here.`,
              quote: loaded,
            }),
            quotedClaim({
              claimId: 'lost',
              evidenceId: caseLawEvidence.evidenceId,
              text: `The judge said ${lost} on these facts.`,
              quote: lost,
            }),
            paraphraseClaim({
              claimId: 'statute',
              text: 'The Act also limits exclusion clauses.',
              evidenceIds: [legislationEvidence.evidenceId],
            }),
          ],
        },
      ],
    }),
  )
  return restoreCaseLawQuotes(await stripCaseLawQuotes(run), async (id) =>
    id === evidence.authorityId ? `Plainly ${loaded} in law.` : null,
  )
}

function renderRun(run: AgentSessionRun) {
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
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return view.container
}

afterEach(cleanup)

describe('a stored answer with a quotation that cannot be loaded again', () => {
  it('withholds only that quotation and keeps the rest of the answer', async () => {
    const restored = await storedRun()
    expect(restored.unresolved).toHaveLength(1)
    const container = renderRun(restored.run)

    expect(await screen.findByText(loaded)).toBeTruthy()
    const link = await screen.findByRole('link', {
      name: '[2025] EWCA Civ 7, paragraph 7',
    })
    expect(link.getAttribute('href')).toBe('/cases/case-law-1#para-7')
    expect(screen.getByRole('note').textContent).toContain(
      'quotation unavailable',
    )
    expect(
      screen.getByText('The Act also limits exclusion clauses.'),
    ).toBeTruthy()
    expect(container.textContent).not.toContain(lost)
    expect(container.textContent).not.toContain('[[case-law:')
    expect(container.textContent).not.toContain('case-law-1')
  })
})
