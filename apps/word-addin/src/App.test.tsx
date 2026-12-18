import '@obiter/test-dom'
import { afterEach, describe, expect, it, vi } from 'bun:test'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { App } from './App'
import type {
  WordHostAdapter,
  WordTrackedChangeItem,
} from './office/word-adapter'

function createFakeAdapter(): {
  adapter: WordHostAdapter
  applied: Array<{ searchText?: string; replacementText: string }>
} {
  const applied: Array<{ searchText?: string; replacementText: string }> = []
  let tracked: WordTrackedChangeItem[] = []
  const adapter: WordHostAdapter = {
    isAvailable: () => true,
    readSelection: async () => ({
      text: 'Liability shall be unlimited.',
      paragraphText: 'Liability shall be unlimited.',
    }),
    readDocumentText: async () => 'Liability shall be unlimited.',
    selectText: async () => true,
    applyTrackedChange: async (input) => {
      applied.push({
        searchText: input.searchText,
        replacementText: input.replacementText,
      })
      tracked = [
        ...tracked,
        {
          id: `tc_${tracked.length + 1}`,
          author: 'Obiter Agent',
          date: '2026-04-01T12:00:00.000Z',
          type: 'Added',
          text: input.replacementText,
        },
      ]
    },
    listTrackedChanges: async () => tracked,
    acceptTrackedChange: async (id) => {
      tracked = tracked.filter((item) => item.id !== id)
    },
    rejectTrackedChange: async (id) => {
      tracked = tracked.filter((item) => item.id !== id)
    },
    listComments: async () => [],
    replyToComment: async () => {},
  }
  return { adapter, applied }
}

describe('Word Add-in App', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('loads session via /api/me, switches Personal/Org workspace, applies Agent tracked change, and accepts it', async () => {
    let activeOrg = 'org_personal'
    vi.spyOn(globalThis, 'fetch').mockImplementation((async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input)
      if (url === '/api/me') {
        return new Response(
          JSON.stringify({
            user: { id: 'usr_1', email: 'counsel@firm.uk', name: 'A. Counsel' },
            activeOrganisationId: activeOrg,
            organisations: [
              { id: 'org_personal', name: 'Personal', kind: 'personal' },
              { id: 'org_firm', name: 'Heilbron LLP', kind: 'organisation' },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url === '/api/me/active-organisation' && init?.method === 'POST') {
        const parsed = JSON.parse(String(init.body)) as {
          organisationId: string
        }
        activeOrg = parsed.organisationId
        return new Response(null, { status: 204 })
      }
      if (url === '/api/matters') {
        return new Response(
          JSON.stringify({
            matters:
              activeOrg === 'org_firm'
                ? [{ id: 'mtr_firm', name: 'Acme Acquisition' }]
                : [{ id: 'mtr_personal', name: 'Drafting Notes' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url === '/api/agent/word-suggest' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            reply: 'Capping liability at 12 months fees aligns with market.',
            proposedEdit: {
              searchText: 'unlimited',
              replacementText: 'capped at 12 months fees',
              rationale: 'Commercial cap',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response('Not found', { status: 404 })
    }) as unknown as typeof fetch)

    const { adapter, applied } = createFakeAdapter()
    render(<App adapter={adapter} />)

    await waitFor(() => expect(screen.getByLabelText('Workspace')).toBeTruthy())

    fireEvent.change(screen.getByLabelText('Workspace'), {
      target: { value: 'org_firm' },
    })

    await waitFor(() =>
      expect((screen.getByLabelText('Matter') as HTMLSelectElement).value).toBe(
        'mtr_firm',
      ),
    )

    fireEvent.change(
      screen.getByLabelText('Ask Obiter Agent about the selected clause'),
      { target: { value: 'Cap liability at 12 months fees' } },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Ask Agent' }))

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Apply as tracked change' }),
      ).toBeTruthy(),
    )

    fireEvent.click(
      screen.getByRole('button', { name: 'Apply as tracked change' }),
    )
    await waitFor(() =>
      expect(
        screen.getByText(/Applied as a native Word tracked change/i),
      ).toBeTruthy(),
    )
    expect(applied).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Changes' }))
    await waitFor(() =>
      expect(screen.getByText('capped at 12 months fees')).toBeTruthy(),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Accept' }))
    await waitFor(() =>
      expect(screen.getByText(/No tracked changes found/i)).toBeTruthy(),
    )
  })
})
