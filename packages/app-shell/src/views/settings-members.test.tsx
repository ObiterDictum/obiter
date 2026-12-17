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
import type { MeResponse, OrganisationMember } from '@obiter/contracts'
import { ApiError } from '../api'

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  members: [] as OrganisationMember[],
}))

const apiModule = { ...(await import('../api')) }
mock.module('../api', () => ({
  ...apiModule,
  apiFetch: mocks.apiFetch,
}))

const organisationMembershipModule = {
  ...(await import('../organisation-membership')),
}
mock.module('../organisation-membership', () => ({
  ...organisationMembershipModule,
  useOrganisationMembers: () => ({
    data: mocks.members,
    isPending: false,
    isError: false,
  }),
  useOrganisationInvites: () => ({
    data: [],
    isPending: false,
    isError: false,
  }),
  useUpdateOrganisationMemberRole: () => ({
    mutate: vi.fn(),
    isPending: false,
    isError: false,
  }),
  useCreateOrganisationInvite: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
  useRevokeOrganisationInvite: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
}))

mock.module('./settings-departed-members', () => ({
  DepartedMembersSection: () => null,
}))

const { MembersSection } = await import('./settings-members')

const OWNER_ME: MeResponse = {
  user: {
    id: 'usr_1',
    email: 'owner@ashcombe.example',
    name: 'Imogen Hartley',
    role: 'owner',
  },
  organisation: { id: 'org_1', name: 'Ashcombe Chambers', plan: 'modular' },
}

const ADMIN_ME: MeResponse = {
  user: {
    id: 'usr_2',
    email: 'admin@ashcombe.example',
    name: 'Alistair Finch',
    role: 'admin',
  },
  organisation: { id: 'org_1', name: 'Ashcombe Chambers', plan: 'modular' },
}

const MEMBER_ME: MeResponse = {
  user: {
    id: 'usr_3',
    email: 'member@ashcombe.example',
    name: 'Callum Whitfield',
    role: 'member',
  },
  organisation: { id: 'org_1', name: 'Ashcombe Chambers', plan: 'modular' },
}

const SAMPLE_MEMBERS: OrganisationMember[] = [
  {
    id: 'usr_1',
    email: 'owner@ashcombe.example',
    name: 'Imogen Hartley',
    role: 'owner',
    licenseStatus: {
      category: 'legal_professional',
      status: 'verified',
      verifiedAt: '2026-01-10T09:00:00Z',
      expiresAt: '2027-01-10T09:00:00Z',
    },
  },
  {
    id: 'usr_2',
    email: 'admin@ashcombe.example',
    name: 'Alistair Finch',
    role: 'admin',
    licenseStatus: {
      category: 'legal_professional',
      status: 'pending',
      verifiedAt: null,
      expiresAt: null,
    },
  },
  {
    id: 'usr_3',
    email: 'member@ashcombe.example',
    name: 'Callum Whitfield',
    role: 'member',
    licenseStatus: {
      category: 'legal_professional',
      status: 'expired',
      verifiedAt: '2025-01-01T09:00:00Z',
      expiresAt: '2026-01-01T09:00:00Z',
    },
    moduleOverrides: [{ moduleId: 'verify', effect: 'deny' }],
  },
  {
    id: 'usr_4',
    email: 'revoked@ashcombe.example',
    name: 'Priya Nair',
    role: 'member',
    licenseStatus: {
      category: 'legal_professional',
      status: 'revoked',
      verifiedAt: '2025-03-01T09:00:00Z',
      expiresAt: null,
    },
  },
  {
    id: 'usr_5',
    email: 'ops@ashcombe.example',
    name: 'Gareth Bellamy',
    role: 'member',
    licenseStatus: {
      category: null,
      status: 'unverified',
      verifiedAt: null,
      expiresAt: null,
    },
  },
  {
    id: 'usr_6',
    email: 'legacy@ashcombe.example',
    name: 'Hannah Osei',
    role: 'member',
  },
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

async function chooseOption(label: string, optionLabel: string) {
  fireEvent.click(screen.getByRole('combobox', { name: label }))
  const option = await screen.findByRole('option', { name: optionLabel })
  fireEvent.focus(option)
  fireEvent.click(option)
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.members = SAMPLE_MEMBERS
})

afterEach(() => {
  cleanup()
})

describe('MembersSection', () => {
  it('renders each member licence verification status badge including default unverified', () => {
    renderWithQuery(<MembersSection me={OWNER_ME} active />)

    expect(
      within(findRowByText('Imogen Hartley')).getByText('Verified'),
    ).toBeTruthy()
    expect(
      within(findRowByText('Alistair Finch')).getByText('Pending'),
    ).toBeTruthy()
    expect(
      within(findRowByText('Callum Whitfield')).getByText('Expired'),
    ).toBeTruthy()
    expect(
      within(findRowByText('Priya Nair')).getByText('Revoked'),
    ).toBeTruthy()
    expect(
      within(findRowByText('Gareth Bellamy')).getByText('Unverified'),
    ).toBeTruthy()
    expect(
      within(findRowByText('Hannah Osei')).getByText('Unverified'),
    ).toBeTruthy()
  })

  it('lets owners and admins expand module access and submit per-module overrides via PUT', async () => {
    mocks.apiFetch.mockResolvedValue({ userId: 'usr_3', overrides: [] })

    renderWithQuery(<MembersSection me={ADMIN_ME} active />)

    const toggle = screen.getByRole('button', {
      name: 'Module access for Callum Whitfield',
    })
    expect(toggle.textContent).toBe('Manage (1)')
    fireEvent.click(toggle)

    expect(screen.getByText('Module access for Callum Whitfield')).toBeTruthy()
    expect(
      screen.getByRole('combobox', {
        name: 'Module access for Callum Whitfield: Verify',
      }).textContent,
    ).toContain('Deny')

    await chooseOption('Module access for Callum Whitfield: Redact', 'Allow')

    await waitFor(() => {
      expect(mocks.apiFetch).toHaveBeenCalledWith(
        '/api/organisations/members/usr_3/modules/redact',
        { method: 'PUT', body: JSON.stringify({ effect: 'allow' }) },
      )
    })

    await chooseOption('Module access for Callum Whitfield: Verify', 'Inherit')

    await waitFor(() => {
      expect(mocks.apiFetch).toHaveBeenCalledWith(
        '/api/organisations/members/usr_3/modules/verify',
        { method: 'PUT', body: JSON.stringify({ effect: 'inherit' }) },
      )
    })
  })

  it('displays seat_limit_reached and API errors clearly in British English', async () => {
    mocks.apiFetch.mockRejectedValueOnce(
      new ApiError(
        'seat_limit_reached',
        'Seat limit reached for Case law.',
        409,
        'req_seat',
      ),
    )

    renderWithQuery(<MembersSection me={OWNER_ME} active />)

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Module access for Callum Whitfield',
      }),
    )

    await chooseOption('Module access for Callum Whitfield: Case law', 'Allow')

    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'Seat limit reached for Case law.',
    )

    mocks.apiFetch.mockRejectedValueOnce(
      new ApiError('seat_limit_reached', '', 409, 'req_seat_empty'),
    )

    await chooseOption('Module access for Callum Whitfield: Agent', 'Allow')

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        'Your organisation has reached its seat limit for this module.',
      )
    })
  })

  it('hides module access controls from plain members while still displaying licence status', () => {
    renderWithQuery(<MembersSection me={MEMBER_ME} active />)

    expect(
      within(findRowByText('Imogen Hartley')).getByText('Verified'),
    ).toBeTruthy()
    expect(
      screen.queryByRole('button', {
        name: 'Module access for Callum Whitfield',
      }),
    ).toBeNull()
  })
})
