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
  completedRun,
  runBase,
  timestamp,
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
}

afterEach(cleanup)

describe('AgentTurn diagram and document creation approval rendering', () => {
  it('renders an interactive diagram block, filters groups and displays linked evidence on node click', async () => {
    renderRun(
      completedRun({
        evidence: [caseLawEvidence],
        deliverables: [
          {
            kind: 'diagram',
            title: 'Notice rules diagram',
            layout: 'hierarchy',
            nodes: [
              {
                id: 'n1',
                label: 'Leading authority',
                subtitle: '[2025] EWCA Civ 10',
                group: 'Authority',
                target: {
                  evidenceId: caseLawEvidence.evidenceId,
                  citation: '[2025] EWCA Civ 10',
                  pinpoint: 'para 14',
                },
              },
              {
                id: 'n2',
                label: 'Two-stage notice test',
                subtitle: '2 elements',
                group: 'Test',
                details: [
                  {
                    badge: '01',
                    label: 'Written notice',
                    description: 'Notice must be delivered in writing.',
                  },
                ],
              },
              {
                id: 'n3',
                label: 'Storage fee statute',
                group: 'Statute',
              },
            ],
            edges: [
              {
                id: 'e1',
                from: 'n1',
                to: 'n2',
                label: 'establishes',
                relation: 'primary',
                evidenceIds: [caseLawEvidence.evidenceId],
              },
              {
                id: 'e2',
                from: 'n1',
                to: 'n3',
                label: 'interprets',
                relation: 'refine',
                evidenceIds: [caseLawEvidence.evidenceId],
              },
            ],
          },
        ],
      }),
    )

    expect(await screen.findByText('Notice rules diagram')).toBeTruthy()
    expect(screen.getByText('3 nodes · 2 edges')).toBeTruthy()
    expect(screen.getByText('01 Written notice')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Statute' }))
    expect(
      screen.queryByRole('button', { name: 'Two-stage notice test' }),
    ).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Storage fee statute' }),
    ).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
  })

  it('draws connectors for incoming citing edges and displays edge reasoning when a node is selected', async () => {
    renderRun(
      completedRun({
        evidence: [
          {
            ...caseLawEvidence,
            speaker: 'unclassified',
          },
        ],
        deliverables: [
          {
            kind: 'diagram',
            title: 'Denton authority map',
            layout: 'hierarchy',
            nodes: [
              {
                id: 'ewca-civ-2014-906',
                label: '[2014] EWCA Civ 906',
                subtitle: 'Denton v TH White',
                group: 'Authority',
              },
              {
                id: 'ewca-civ-2022-355',
                label: '[2022] EWCA Civ 355',
                subtitle: 'Good Law Project',
                group: 'Authority',
                target: {
                  evidenceId: caseLawEvidence.evidenceId,
                  citation: '[2022] EWCA Civ 355',
                  pinpoint: '[79]',
                },
              },
            ],
            edges: [
              {
                id: 'e-in-1',
                from: 'ewca-civ-2022-355',
                to: 'ewca-civ-2014-906',
                label: 'applies',
                relation: 'support',
                note: 'Applies the Denton three-stage test to late service.\n\n“The three-stage guidance in Denton applies by analogy.”',
                evidenceIds: [caseLawEvidence.evidenceId],
              },
            ],
          },
        ],
      }),
    )

    expect(await screen.findByText('Denton authority map')).toBeTruthy()
    expect(screen.getAllByText('applied by').length).toBeGreaterThanOrEqual(2)
    expect(
      screen.getByText('Applies the Denton three-stage test to late service.'),
    ).toBeTruthy()
    expect(
      screen.getByText(
        '“The three-stage guidance in Denton applies by analogy.”',
      ),
    ).toBeTruthy()
    expect(screen.queryByText('unclassified')).toBeNull()
  })

  it('renders a clear staged document creation approval notice when waiting_for_approval', async () => {
    renderRun({
      ...runBase,
      status: 'waiting_for_approval',
      stopReason: null,
      pendingApproval: {
        id: 'approval_doc_1',
        kind: 'document_creation',
        payloadSha256: 'a'.repeat(64),
        baseVersionId: null,
        documentPreview: {
          title: 'Client advice note',
          filename: 'client-advice.docx',
          sectionCount: 4,
          wordCount: 650,
        },
        expiresAt: timestamp,
      },
    })

    expect(
      await screen.findByText('Document draft staged for approval'),
    ).toBeTruthy()
    expect(
      screen.getByText(
        'Client advice note (client-advice.docx) · 4 sections · 650 words',
      ),
    ).toBeTruthy()
    expect(
      screen.getByText(
        'Nothing has been written yet. Review and approve to apply.',
      ),
    ).toBeTruthy()
  })
})
