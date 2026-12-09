import '@obiter/test-dom'
import { afterEach, describe, expect, it, mock } from 'bun:test'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { caseLawEvidence } from '@obiter/contracts/agent-session-test-fixtures'
import { AuthorityMapButton } from './AuthorityMapButton'

const originalFetch = globalThis.fetch

afterEach(() => {
  cleanup()
  globalThis.fetch = originalFetch
})

function renderButton(target: {
  citation?: string | null
  statute?: string | null
  title: string
}) {
  const root = createRootRoute()
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: '/',
        component: () => <AuthorityMapButton target={target} />,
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

describe('AuthorityMapButton', () => {
  it('fetches and renders an interactive authority diagram when clicked', async () => {
    const fetchMock = mock(
      async () =>
        new Response(
          JSON.stringify({
            available: true,
            diagram: {
              kind: 'diagram',
              title: 'Bank Mellat authority map',
              layout: 'graph',
              nodes: [
                {
                  id: 'n1',
                  label: 'Bank Mellat',
                  target: {
                    evidenceId: caseLawEvidence.evidenceId,
                    citation: '[2013] UKSC 39',
                  },
                },
                {
                  id: 'n2',
                  label: 'Proportionality',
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
              ],
            },
            evidence: [caseLawEvidence],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    renderButton({
      citation: '[2013] UKSC 39',
      title: 'Bank Mellat v HM Treasury',
    })
    fireEvent.click(
      await screen.findByRole('button', { name: 'Authority map' }),
    )

    expect(await screen.findByText('Bank Mellat authority map')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const calledUrl = String(
      (fetchMock.mock.calls[0] as unknown[] | undefined)?.[0] ?? '',
    )
    expect(calledUrl).toContain('/api/search/authority-map')
    expect(calledUrl).toContain('citation=%5B2013%5D+UKSC+39')
  })

  it('shows a plain notice when no authority map is recorded yet', async () => {
    globalThis.fetch = mock(
      async () =>
        new Response(
          JSON.stringify({
            available: true,
            diagram: null,
            evidence: [],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    ) as unknown as typeof fetch

    renderButton({
      statute: 'ukpga/1998/42',
      title: 'Human Rights Act 1998',
    })
    fireEvent.click(
      await screen.findByRole('button', { name: 'Authority map' }),
    )

    expect(
      await screen.findByText(
        'No verified authority map is recorded for this source yet.',
      ),
    ).toBeTruthy()
  })
})
