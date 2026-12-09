import '@obiter/test-dom'
import { afterEach, describe, expect, it } from 'bun:test'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { AuthorityMapExplorerView } from './AuthorityMapExplorerView'

function renderWithRouter() {
  const rootRoute = createRootRoute()
  const mapRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/map',
    component: () => <AuthorityMapExplorerView />,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([mapRoute]),
    history: createMemoryHistory({ initialEntries: ['/map'] }),
  })
  return render(<RouterProvider router={router} />)
}

const originalFetch = globalThis.fetch

afterEach(() => {
  cleanup()
  globalThis.fetch = originalFetch
})

describe('AuthorityMapExplorerView', () => {
  it('loads stats, catalog, and interactive diagram and switches focus on click', async () => {
    const requestedUrls: string[] = []
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString()
      requestedUrls.push(url)
      if (url.includes('/api/search/documents/')) {
        return new Response(
          JSON.stringify({
            document: {
              id: 'uksc-2013-39',
              title: 'Bank Mellat v HM Treasury (No 2)',
              neutralCitation: '[2013] UKSC 39',
              court: 'uksc',
              dateDecided: '2013-06-19',
              sourceUrl: 'https://caselaw.nationalarchives.gov.uk/uksc/2013/39',
              paragraphs: [
                {
                  id: 'p-74',
                  paragraphNumber: 74,
                  text: 'It is necessary to determine whether the objective is sufficiently important.',
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      const isAuthority = url.includes('focusId=uksc-2013-39')
      return new Response(
        JSON.stringify({
          available: true,
          stats: {
            authorities: 73278,
            concepts: 2700,
            tests: 2312,
            edges: 8490,
          },
          catalog: [
            {
              id: 'concept:proportionality',
              kind: 'concept',
              label: 'Proportionality',
              subtitle: 'Four-stage justification test',
              edgeCount: 14,
            },
            {
              id: 'uksc-2013-39',
              kind: 'authority',
              label: '[2013] UKSC 39',
              subtitle: 'Bank Mellat v HM Treasury (No 2)',
              edgeCount: 15,
            },
          ],
          focusedId: isAuthority ? 'uksc-2013-39' : 'concept:proportionality',
          diagram: {
            kind: 'diagram',
            title: isAuthority
              ? '[2013] UKSC 39 — Bank Mellat'
              : 'Proportionality',
            layout: 'hierarchy',
            nodes: [
              {
                id: 'n1',
                label: 'Proportionality',
                group: 'Concept',
                status: 'active',
              },
              {
                id: 'n2',
                label: '[2013] UKSC 39',
                group: 'Authority',
                target: {
                  evidenceId: 'ev:1',
                  citation: '[2013] UKSC 39',
                  pinpoint: '[74]',
                },
              },
            ],
            edges: [
              {
                id: 'e1',
                from: 'n1',
                to: 'n2',
                label: 'establishes',
                relation: 'primary',
                evidenceIds: ['ev:1'],
              },
              {
                id: 'e2',
                from: 'n1',
                to: 'n2',
                label: 'applies',
                relation: 'support',
                evidenceIds: ['ev:1'],
              },
            ],
          },
          evidence: [
            {
              kind: 'case_law_paragraph',
              evidenceId: 'ev:1',
              authorityId: 'uksc-2013-39',
              title: 'Bank Mellat v HM Treasury (No 2)',
              neutralCitation: '[2013] UKSC 39',
              paragraphNumber: 74,
              court: 'uksc',
              decisionDate: '2013-06-19',
              speaker: 'Lord Reed',
              passageType: 'reasoning',
              treatmentStatus: 'not_checked',
              treatmentNote: null,
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }) as typeof fetch

    const view = renderWithRouter()

    await waitFor(() => {
      expect(view.getByText('73,278 authorities')).toBeTruthy()
      expect(view.getByText('8,490 verified links')).toBeTruthy()
      expect(
        view.getAllByText('establishes · applies').length,
      ).toBeGreaterThanOrEqual(1)
    })

    fireEvent.click(view.getByRole('button', { name: 'Open judgment' }))

    await waitFor(() => {
      expect(
        view.getByText(
          'It is necessary to determine whether the objective is sufficiently important.',
        ),
      ).toBeTruthy()
    })

    fireEvent.click(view.getByRole('button', { name: 'Close' }))

    await waitFor(() => {
      expect(
        view.getByRole('button', { name: /Bank Mellat v HM Treasury/i }),
      ).toBeTruthy()
    })

    fireEvent.click(
      view.getByRole('button', { name: /Bank Mellat v HM Treasury/i }),
    )

    await waitFor(() => {
      expect(
        requestedUrls.some((url) =>
          url.includes('focusId=uksc-2013-39&focusKind=authority'),
        ),
      ).toBe(true)
    })
  })
})
