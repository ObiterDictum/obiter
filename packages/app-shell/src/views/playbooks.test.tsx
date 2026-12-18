import '@obiter/test-dom'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { MeResponse, Playbook, PlaybookRule } from '@obiter/contracts'
import { PlaybooksRouteView } from './playbooks'

const apiFetchMock = mock()
const apiFetchValidatedMock = mock()

mock.module('../api', () => ({
  ApiError: class ApiError extends Error {},
  isApiNotFound: () => false,
  apiFetch: apiFetchMock,
  apiFetchValidated: apiFetchValidatedMock,
}))

const sampleMe: MeResponse = {
  user: {
    id: 'usr_1',
    email: 'claire@harringtonvale.co.uk',
    name: 'Claire Bennett',
    role: 'member',
  },
  organisation: {
    id: 'org_1',
    name: 'Harrington Vale LLP',
    plan: 'modular',
  },
  entitlements: [
    {
      moduleId: 'playbooks',
      enabled: true,
      reason: 'ok',
      capabilities: {},
    },
  ],
}

const samplePlaybook: Playbook = {
  id: 'pbk_1',
  organisationId: 'org_1',
  name: 'Commercial SaaS Negotiation Guide',
  description: 'Standard vendor and customer positions for UK B2B SaaS.',
  jurisdiction: 'England & Wales',
  sourceFilename: 'Commercial-SaaS-Playbook-2026.pdf',
  ruleCount: 2,
  createdAt: '2026-06-18T10:00:00.000Z',
  updatedAt: '2026-06-18T10:00:00.000Z',
}

const sampleRules: PlaybookRule[] = [
  {
    id: 'pbr_1',
    playbookId: 'pbk_1',
    clauseArea: 'Limitation of liability',
    position: 'Cap aggregate liability at 12 months fees',
    guidance:
      'Require a mutual aggregate cap equal to 12 months fees paid or payable.',
    severity: 'standard',
    sampleClause:
      'Aggregate liability shall not exceed the Fees paid in the preceding 12 months.',
    escalationOwner: null,
    sourceReference: '§ 4.2, Table 1',
  },
  {
    id: 'pbr_2',
    playbookId: 'pbk_1',
    clauseArea: 'Indemnities',
    position: 'Uncapped consequential loss indemnity',
    guidance:
      'Reject uncapped consequential loss indemnities and escalate if counterparty refuses.',
    severity: 'unacceptable',
    sampleClause: null,
    escalationOwner: 'Head of Commercial',
    sourceReference: 'Table 2, Row 3',
  },
]

function renderPlaybooks(me: MeResponse = sampleMe) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  client.setQueryData(['current-user'], me)
  return render(
    <QueryClientProvider client={client}>
      <PlaybooksRouteView />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  apiFetchMock.mockReset()
  apiFetchValidatedMock.mockReset()
})

afterEach(() => {
  cleanup()
})

describe('PlaybooksRouteView', () => {
  it('renders firm playbooks, rule positions, sample clauses, and source citations', async () => {
    apiFetchValidatedMock.mockImplementation((path: string) => {
      if (path === '/api/playbooks') {
        return Promise.resolve({ playbooks: [samplePlaybook] })
      }
      if (path === '/api/playbooks/pbk_1') {
        return Promise.resolve({ playbook: samplePlaybook, rules: sampleRules })
      }
      return Promise.reject(new Error(`Unexpected path: ${path}`))
    })

    renderPlaybooks()

    expect(await screen.findByText('Limitation of liability')).toBeTruthy()
    expect(screen.getByText('§ 4.2, Table 1')).toBeTruthy()
    expect(screen.getByText('Table 2, Row 3')).toBeTruthy()
    expect(
      screen.getByText(
        'Aggregate liability shall not exceed the Fees paid in the preceding 12 months.',
      ),
    ).toBeTruthy()
    expect(screen.getByText('Escalate to: Head of Commercial')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Unacceptable (1)' }))
    expect(screen.queryByText('Limitation of liability')).toBeNull()
    expect(screen.getByText('Indemnities')).toBeTruthy()
  })

  it('compiles a playbook from guide text and surfaces rejected lines lacking citations', async () => {
    const compiledPlaybook: Playbook = {
      ...samplePlaybook,
      id: 'pbk_2',
      name: 'Mutual NDA Guide',
      sourceFilename: 'nda-guide.md',
      ruleCount: 1,
    }
    const compiledRules: PlaybookRule[] = [
      {
        id: 'pbr_9',
        playbookId: 'pbk_2',
        clauseArea: 'Confidentiality term',
        position: '3 years from disclosure',
        guidance:
          'Accept 3 years standard; 5 years fallback for trade secrets.',
        severity: 'fallback',
        sampleClause: null,
        escalationOwner: null,
        sourceReference: '§ 2.1',
      },
    ]

    let listed: Playbook[] = []
    apiFetchValidatedMock.mockImplementation((path: string) => {
      if (path === '/api/playbooks') {
        return Promise.resolve({ playbooks: listed })
      }
      if (path === '/api/playbooks/compile') {
        listed = [compiledPlaybook]
        return Promise.resolve({
          playbook: compiledPlaybook,
          rules: compiledRules,
          rejectedLineCount: 3,
        })
      }
      if (path === '/api/playbooks/pbk_2') {
        return Promise.resolve({
          playbook: compiledPlaybook,
          rules: compiledRules,
        })
      }
      return Promise.reject(new Error(`Unexpected path: ${path}`))
    })

    renderPlaybooks()

    await screen.findByText('No negotiation playbooks yet')
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Compile from guide' })[0],
    )

    fireEvent.change(
      screen.getByPlaceholderText('Commercial SaaS Guide 2026'),
      {
        target: { value: 'Mutual NDA Guide' },
      },
    )
    fireEvent.change(screen.getByPlaceholderText('England & Wales'), {
      target: { value: 'England & Wales' },
    })
    fireEvent.change(
      screen.getByPlaceholderText('Commercial-Negotiation-Guide.pdf'),
      {
        target: { value: 'nda-guide.md' },
      },
    )
    fireEvent.change(
      screen.getByPlaceholderText(/§ 4\.2 Limitation of liability/u),
      {
        target: {
          value:
            '§ 2.1 Confidentiality term | Fallback: 3 years from disclosure; 5 years for trade secrets.',
        },
      },
    )

    fireEvent.click(screen.getByRole('button', { name: 'Compile playbook' }))

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain(
        '3 lines were rejected for lacking a verifiable source citation',
      )
    })
    expect(await screen.findByText('Confidentiality term')).toBeTruthy()
    expect(screen.getByText('§ 2.1')).toBeTruthy()
  })

  it('deletes a playbook when delete action is clicked', async () => {
    let listed: Playbook[] = [samplePlaybook]
    apiFetchValidatedMock.mockImplementation((path: string) => {
      if (path === '/api/playbooks') {
        return Promise.resolve({ playbooks: listed })
      }
      if (path === '/api/playbooks/pbk_1') {
        return Promise.resolve({ playbook: samplePlaybook, rules: sampleRules })
      }
      return Promise.reject(new Error(`Unexpected path: ${path}`))
    })
    apiFetchMock.mockImplementation((path: string) => {
      if (path === '/api/playbooks/pbk_1') {
        listed = []
        return Promise.resolve(undefined)
      }
      return Promise.reject(new Error(`Unexpected delete path: ${path}`))
    })

    renderPlaybooks()

    await screen.findByText('Limitation of liability')
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Delete Commercial SaaS Negotiation Guide',
      }),
    )

    await waitFor(() => {
      expect(apiFetchMock).toHaveBeenCalledWith('/api/playbooks/pbk_1', {
        method: 'DELETE',
      })
    })
    expect(await screen.findByText('No negotiation playbooks yet')).toBeTruthy()
  })
})
