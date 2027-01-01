import '@obiter/test-dom'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../scripts/test/vitest-compat'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { MeResponse, OrganisationModule } from '@obiter/contracts'

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  apiFetchValidated: vi.fn(),
  createInvite: vi.fn(),
}))

const apiModule = { ...(await import('../api')) }
mock.module('../api', () => ({
  ...apiModule,
  apiFetch: mocks.apiFetch,
  apiFetchValidated: mocks.apiFetchValidated,
}))

const organisationMembershipModule = {
  ...(await import('../organisation-membership')),
}
mock.module('../organisation-membership', () => ({
  ...organisationMembershipModule,
  useCreateOrganisationInvite: () => ({
    mutateAsync: mocks.createInvite,
    isPending: false,
  }),
}))

const { ModulesSection } = await import('./settings-modules')

const OWNER_ME: MeResponse = {
  user: {
    id: 'usr_1',
    email: 'owner@ashcombe.example',
    name: 'Imogen Hartley',
    role: 'owner',
  },
  organisation: { id: 'org_1', name: 'Ashcombe Chambers', plan: 'modular' },
}

function makeModule(
  overrides: Partial<OrganisationModule> & Pick<OrganisationModule, 'moduleId'>,
): OrganisationModule {
  return {
    status: 'active',
    source: 'beta_grant',
    defaultMemberAccess: 'allow',
    seatLimit: null,
    seatsUsed: 0,
    trialEndsAt: null,
    graceEndsAt: null,
    ...overrides,
  }
}

const SAMPLE_MODULES: OrganisationModule[] = [
  makeModule({ moduleId: 'matters', seatsUsed: 12 }),
  makeModule({
    moduleId: 'case_law',
    source: 'stripe',
    seatLimit: 25,
    seatsUsed: 14,
  }),
  makeModule({
    moduleId: 'authority_map',
    status: 'trialing',
    source: 'stripe',
    defaultMemberAccess: 'deny',
    seatLimit: 10,
    seatsUsed: 3,
  }),
  makeModule({ moduleId: 'verify', seatLimit: 20, seatsUsed: 8 }),
  makeModule({
    moduleId: 'redact',
    status: 'disabled',
    source: 'self_serve',
    defaultMemberAccess: 'deny',
  }),
]

function renderWithQuery(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
})

describe('ModulesSection', () => {
  it('sends PATCH when toggling a module switch', async () => {
    mocks.apiFetchValidated.mockResolvedValue({ modules: SAMPLE_MODULES })
    mocks.apiFetch.mockResolvedValue({ module: SAMPLE_MODULES[4] })

    renderWithQuery(<ModulesSection me={OWNER_ME} active />)

    const toggle = await screen.findByRole('switch', { name: 'Enable Redact' })
    fireEvent.click(toggle)

    await waitFor(() => {
      expect(mocks.apiFetch).toHaveBeenCalledWith(
        '/api/organisations/org_1/modules/redact',
        { method: 'PATCH', body: JSON.stringify({ enabled: true }) },
      )
    })
  })
})
