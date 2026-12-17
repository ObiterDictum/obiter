import '@obiter/test-dom'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../scripts/test/vitest-compat'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { MeResponse, OrganisationModule } from '@obiter/contracts'
import { ApiError } from '../api'
import { SETTINGS_SECTIONS, settingsSectionFrom } from '../settings-sections'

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
const { InviteMemberForm } = await import('./settings-invites')

const OWNER_ME: MeResponse = {
  user: {
    id: 'usr_1',
    email: 'owner@ashcombe.example',
    name: 'Imogen Hartley',
    role: 'owner',
  },
  organisation: { id: 'org_1', name: 'Ashcombe Chambers', plan: 'modular' },
}

const MEMBER_ME: MeResponse = {
  user: {
    id: 'usr_2',
    email: 'member@ashcombe.example',
    name: 'Callum Whitfield',
    role: 'member',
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

function findRowByText(label: string): HTMLElement {
  const row = screen
    .getAllByRole('row')
    .find((candidate) => within(candidate).queryByText(label))
  if (!row) throw new Error(`Expected table row containing "${label}"`)
  return row
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
})

describe('ModulesSection', () => {
  it('renders organisation modules, seat usage, and license-bound badges', async () => {
    mocks.apiFetchValidated.mockResolvedValue({ modules: SAMPLE_MODULES })

    renderWithQuery(<ModulesSection me={OWNER_ME} active />)

    expect(await screen.findByText('Matters')).toBeTruthy()
    expect(screen.getByText('12 / Unlimited')).toBeTruthy()
    expect(screen.getByText('14 / 25')).toBeTruthy()
    expect(screen.getByText('3 / 10')).toBeTruthy()
    expect(screen.getByText('8 / 20')).toBeTruthy()

    const badgeText = 'Verified legal-professional eligibility required'
    expect(within(findRowByText('Case law')).getByText(badgeText)).toBeTruthy()
    expect(
      within(findRowByText('Authority map')).getByText(badgeText),
    ).toBeTruthy()
    expect(within(findRowByText('Verify')).getByText(badgeText)).toBeTruthy()
    expect(within(findRowByText('Matters')).queryByText(badgeText)).toBeNull()
    expect(within(findRowByText('Redact')).queryByText(badgeText)).toBeNull()
  })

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

  it('shows an honest unavailable state when the API returns 404', async () => {
    mocks.apiFetchValidated.mockRejectedValue(
      new ApiError('storage_unavailable', 'Route not found.', 404, 'req_404'),
    )

    renderWithQuery(<ModulesSection me={OWNER_ME} active />)

    expect(
      await screen.findByText('Module controls are not available yet'),
    ).toBeTruthy()
  })

  it('does not render for plain members', () => {
    const { container } = renderWithQuery(
      <ModulesSection me={MEMBER_ME} active />,
    )
    expect(container.innerHTML).toBe('')
  })
})

describe('SETTINGS_SECTIONS gating', () => {
  it('shows Modules to owners and admins, and hides it from plain members', () => {
    const modulesSection = SETTINGS_SECTIONS.find(
      (section) => section.id === 'modules',
    )
    expect(modulesSection?.available(OWNER_ME)).toBe(true)
    expect(
      modulesSection?.available({
        ...MEMBER_ME,
        user: { ...MEMBER_ME.user, role: 'admin' },
      }),
    ).toBe(true)
    expect(modulesSection?.available(MEMBER_ME)).toBe(false)
    expect(settingsSectionFrom('modules', MEMBER_ME)).toBe('account')
  })

  it('hides Agent and Integrations when entitlements disable agent, and shows them when undefined', () => {
    const agentSection = SETTINGS_SECTIONS.find(
      (section) => section.id === 'agent',
    )
    const integrationsSection = SETTINGS_SECTIONS.find(
      (section) => section.id === 'integrations',
    )
    expect(agentSection?.available(OWNER_ME)).toBe(true)
    expect(integrationsSection?.available(OWNER_ME)).toBe(true)

    const meWithAgentDisabled: MeResponse = {
      ...OWNER_ME,
      entitlements: [
        {
          moduleId: 'agent',
          enabled: false,
          reason: 'module_not_enabled',
          capabilities: {},
        },
      ],
    }

    expect(agentSection?.available(meWithAgentDisabled)).toBe(false)
    expect(integrationsSection?.available(meWithAgentDisabled)).toBe(false)
    expect(settingsSectionFrom('agent', meWithAgentDisabled)).toBe('account')
    expect(settingsSectionFrom('integrations', meWithAgentDisabled)).toBe(
      'account',
    )
  })
})

describe('InviteMemberForm', () => {
  it('submits with legalRoleAttested false when the optional checkbox is left unchecked', async () => {
    mocks.createInvite.mockResolvedValue({ id: 'inv_1' })

    renderWithQuery(<InviteMemberForm organisationId="org_1" role="owner" />)

    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'ops@ashcombe.example' },
    })

    const sendButton = screen.getByRole('button', { name: 'Send invite' })
    expect(sendButton).toHaveProperty('disabled', false)

    fireEvent.click(sendButton)

    await waitFor(() => {
      expect(mocks.createInvite).toHaveBeenCalledWith({
        email: 'ops@ashcombe.example',
        role: 'member',
        legalRoleAttested: false,
      })
    })
  })
})
