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
})
