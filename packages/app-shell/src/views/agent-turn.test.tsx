import '@obiter/test-dom'
import { afterEach, describe, expect, it } from 'bun:test'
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
  caseLawEvidence,
  checked,
  completedRun,
  evidence,
  framingClaim,
  inferenceClaim,
  legislationEvidence,
  modelCheck,
  negativeClaim,
  paraphraseClaim,
  quotedClaim,
  reportedQuotedClaim,
  searchEvidence,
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
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return parsed
}

afterEach(cleanup)

describe('claim kinds', () => {
  it('links paraphrase, inference, negative and framing claims to their sources', async () => {
    renderRun(
      completedRun({
        deliverables: [
          {
            kind: 'prose',
            claims: [
              quotedClaim(),
              paraphraseClaim(),
              inferenceClaim(),
              negativeClaim(),
              framingClaim(),
            ],
          },
        ],
        evidence: [evidence, searchEvidence],
      }),
    )
    await screen.findByText('A paraphrased finding.')
    expect(screen.getByText('Analysis:')).toBeTruthy()
    const restsOn = screen.getByRole('link', { name: 'claim 1' })
    expect(restsOn.getAttribute('href')).toBe('#claim-run_1-claim_1')
    expect(
      screen.getByRole('button', {
        name: 'Show evidence 2: Search: negligence exclusion',
      }),
    ).toBeTruthy()
    expect(
      screen.getByText('The question concerns exclusion clauses.'),
    ).toBeTruthy()
  })

  it('labels reported material so it does not read as a statement of law', async () => {
    renderRun(
      completedRun({
        deliverables: [{ kind: 'prose', claims: [reportedQuotedClaim()] }],
        evidence: [caseLawEvidence],
      }),
    )
    expect(await screen.findByText('Reported:')).toBeTruthy()
  })
})

describe('claim checks', () => {
  it('shows overstated and not addressed verdicts as accessible warnings without expanding', async () => {
    for (const [verdict, label] of [
      ['overstated', 'Model check by checker-small: overstated'],
      ['not_addressed', 'Model check by checker-small: not addressed'],
    ] as const) {
      renderRun(
        completedRun({
          deliverables: [
            {
              kind: 'prose',
              claims: [quotedClaim({ check: modelCheck(verdict) })],
            },
          ],
        }),
      )
      const note = await screen.findByRole('note')
      expect(note.textContent).toBe(`Warning: ${label}`)
      expect(note.querySelector('svg[aria-hidden="true"]')).toBeTruthy()
      expect(screen.getByText(label)).toBeTruthy()
      cleanup()
    }
  })

  it('shows an unconfirmed source check warning without expanding and keeps it for screen readers', async () => {
    renderRun(
      completedRun({
        deliverables: [
          {
            kind: 'prose',
            claims: [
              paraphraseClaim({
                check: {
                  deterministic: 'passed',
                  model: null,
                  modelCheckStatus: 'unconfirmed',
                },
              }),
            ],
          },
        ],
      }),
    )
    const note = await screen.findByRole('note')
    expect(note.textContent).toBe(
      "Warning: Couldn't confirm the source supports this",
    )
    expect(note.querySelector('svg[aria-hidden="true"]')).toBeTruthy()
    expect(
      screen.getByText("Couldn't confirm the source supports this"),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Show evidence 1/ }))
    expect(
      await screen.findByText('Citation matched to a served source'),
    ).toBeTruthy()
    expect(
      screen.getByText("Couldn't confirm the source supports this"),
    ).toBeTruthy()
  })

  it('never says verified or checked against the source for any check combination', async () => {
    const checks = [
      checked,
      { deterministic: 'passed', model: null, modelCheckStatus: 'unconfirmed' },
      { deterministic: 'passed', model: null, modelCheckStatus: 'skipped' },
      { deterministic: 'passed', model: null, modelCheckStatus: 'not_needed' },
      modelCheck('supported'),
      modelCheck('overstated'),
      modelCheck('not_addressed'),
    ]
    for (const check of checks) {
      renderRun(
        completedRun({
          deliverables: [{ kind: 'prose', claims: [quotedClaim({ check })] }],
        }),
      )
      fireEvent.click(
        await screen.findByRole('button', { name: /Show evidence 1/ }),
      )
      await screen.findByText('Quote found word for word in source')
      expect(screen.queryByText(/verified/i)).toBeNull()
      expect(screen.queryByText('Checked against the source')).toBeNull()
      cleanup()
    }
  })
})

describe('evidence panel', () => {
  it('opens case law detail with its treatment shown plainly', async () => {
    renderRun(
      completedRun({
        deliverables: [
          {
            kind: 'prose',
            claims: [
              quotedClaim({
                text: 'The clause is unfair.',
                quote: 'unfair',
                evidenceId: 'case-law-1:p:7',
                use: 'support',
              }),
            ],
          },
        ],
        evidence: [caseLawEvidence],
      }),
    )
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Show evidence 1: C v D [2025] EWCA Civ 7, para 7',
      }),
    )
    expect(screen.getByText('EWCA Civ')).toBeTruthy()
    expect(screen.getByText('14 Feb 2025')).toBeTruthy()
    expect(screen.getByText('Lord Justice Example')).toBeTruthy()
    expect(screen.getByText('Reasoning')).toBeTruthy()
    expect(screen.getByText('Not checked')).toBeTruthy()
    expect(
      screen.getByText('Open judgment').closest('a')?.getAttribute('href'),
    ).toBe('/cases/case-law-1#para-7')
  })

  it('opens legislation with its currency note', async () => {
    renderRun(
      completedRun({
        deliverables: [
          {
            kind: 'prose',
            claims: [
              quotedClaim({
                text: 'Section 1 applies.',
                quote: 'applies',
                evidenceId: 'legislation-1:s:1',
              }),
            ],
          },
        ],
        evidence: [legislationEvidence],
      }),
    )
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Show evidence 1: Example Act 2024, section/1',
      }),
    )
    expect(screen.getByText('In force')).toBeTruthy()
    expect(screen.getByText('Checked against the current version')).toBeTruthy()
    expect(
      screen
        .getByRole('link', { name: 'Open legislation' })
        .getAttribute('href'),
    ).toBe('/ln/section/1')
  })
})
