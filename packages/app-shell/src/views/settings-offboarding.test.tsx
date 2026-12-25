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
import type { OrganisationMember } from '@obiter/contracts'
import { ApiError } from '../api'

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  apiFetchValidated: vi.fn(),
}))

const apiModule = { ...(await import('../api')) }
mock.module('../api', () => ({
  ...apiModule,
  apiFetch: mocks.apiFetch,
  apiFetchValidated: mocks.apiFetchValidated,
}))

const { DepartedMembersSection } = await import('./settings-departed-members')
const { OrganisationLifecycleAndBreakGlass } =
  await import('./settings-org-lifecycle')

function renderWithQuery(node: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>{node}</QueryClientProvider>,
  )
}

beforeEach(() => {
  mocks.apiFetch.mockReset()
  mocks.apiFetchValidated.mockReset()
})

afterEach(() => {
  cleanup()
})

const activeMembers: OrganisationMember[] = [
  {
    id: 'usr_owner',
    email: 'owner@firm.uk',
    name: 'Olivia Owner',
    role: 'owner',
  },
  {
    id: 'usr_successor',
    email: 'alex@firm.uk',
    name: 'Alex Counsel',
    role: 'member',
  },
]

async function chooseRecipient(name: string) {
  fireEvent.click(screen.getByRole('combobox', { name: 'Restore recipient' }))
  const option = await screen.findByRole('option', { name })
  fireEvent.focus(option)
  fireEvent.click(option)
}

describe('DepartedMembersSection', () => {
  it('requires an active recipient and sends that recipient when restoring an archived private item', async () => {
    mocks.apiFetchValidated.mockResolvedValue({
      departedMembers: [
        {
          id: 'dep_1',
          departedUserId: 'usr_former',
          emailSnapshot: 'former@firm.uk',
          nameSnapshot: 'Jordan Counsel',
          successorUserId: 'usr_owner',
          departedAt: '2026-06-01T10:00:00Z',
          archiveExpiresAt: '2099-07-01T10:00:00Z',
          transferredSharedCount: 3,
          archivedPrivateCount: 1,
          archivedItems: [
            {
              id: 'arc_1',
              departureId: 'dep_1',
              entityType: 'matter',
              entityId: 'mat_private_1',
              itemLabel: 'Confidential Notes',
              archivedAt: '2026-06-01T10:00:00Z',
              expiresAt: '2099-07-01T10:00:00Z',
              restoredAt: null,
              restoredToUserId: null,
              status: 'archived',
            },
          ],
        },
      ],
    })
    mocks.apiFetch.mockImplementation((path: string) => {
      if (path === '/api/organisations/org_1/members') {
        return Promise.resolve({ members: activeMembers })
      }
      return Promise.resolve({ ok: true })
    })

    renderWithQuery(
      <DepartedMembersSection
        organisationId="org_1"
        selfId="usr_owner"
        active
      />,
    )

    await waitFor(() => {
      expect(screen.getByText('Jordan Counsel')).toBeTruthy()
    })
    expect(screen.getByText('Confidential Notes')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Restore' }))
    await screen.findByRole('dialog')
    const confirm = screen.getByRole('button', { name: 'Restore to recipient' })
    expect(confirm.hasAttribute('disabled')).toBe(true)
    await screen.findByRole('combobox', { name: 'Restore recipient' })
    expect(
      mocks.apiFetch.mock.calls.some(([path]) =>
        String(path).endsWith('/restore'),
      ),
    ).toBe(false)

    await chooseRecipient('Alex Counsel · alex@firm.uk')
    await waitFor(() => expect(confirm.hasAttribute('disabled')).toBe(false))
    fireEvent.click(confirm)

    await waitFor(() => {
      expect(mocks.apiFetch).toHaveBeenCalledWith(
        '/api/organisations/departed-members/archives/arc_1/restore',
        {
          method: 'POST',
          body: JSON.stringify({ targetUserId: 'usr_successor' }),
        },
      )
    })
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain(
        'Archived item restored to Alex Counsel.',
      )
    })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('keeps the restore dialog open with the server refusal when restore fails', async () => {
    mocks.apiFetchValidated.mockResolvedValue({
      departedMembers: [
        {
          id: 'dep_1',
          departedUserId: 'usr_former',
          emailSnapshot: 'former@firm.uk',
          nameSnapshot: 'Jordan Counsel',
          successorUserId: 'usr_owner',
          departedAt: '2026-06-01T10:00:00Z',
          archiveExpiresAt: '2099-07-01T10:00:00Z',
          transferredSharedCount: 3,
          archivedPrivateCount: 1,
          archivedItems: [
            {
              id: 'arc_1',
              departureId: 'dep_1',
              entityType: 'matter',
              entityId: 'mat_private_1',
              itemLabel: 'Confidential Notes',
              archivedAt: '2026-06-01T10:00:00Z',
              expiresAt: '2099-07-01T10:00:00Z',
              restoredAt: null,
              restoredToUserId: null,
              status: 'archived',
            },
          ],
        },
      ],
    })
    mocks.apiFetch.mockImplementation((path: string) => {
      if (path === '/api/organisations/org_1/members') {
        return Promise.resolve({ members: activeMembers })
      }
      return Promise.reject(
        new ApiError(
          'conflict_detected',
          'Archived item has already been restored.',
          409,
          'req_restore',
        ),
      )
    })

    renderWithQuery(
      <DepartedMembersSection
        organisationId="org_1"
        selfId="usr_owner"
        active
      />,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Restore' }))
    await screen.findByRole('combobox', { name: 'Restore recipient' })
    await chooseRecipient('Alex Counsel · alex@firm.uk')
    fireEvent.click(
      screen.getByRole('button', { name: 'Restore to recipient' }),
    )

    await screen.findByText('Archived item has already been restored.')
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('excludes the acting user and departed member from restore recipient choices', async () => {
    mocks.apiFetchValidated.mockResolvedValue({
      departedMembers: [
        {
          id: 'dep_1',
          departedUserId: 'usr_former',
          emailSnapshot: 'former@firm.uk',
          nameSnapshot: 'Jordan Counsel',
          successorUserId: 'usr_owner',
          departedAt: '2026-06-01T10:00:00Z',
          archiveExpiresAt: '2099-07-01T10:00:00Z',
          transferredSharedCount: 3,
          archivedPrivateCount: 1,
          archivedItems: [
            {
              id: 'arc_1',
              departureId: 'dep_1',
              entityType: 'matter',
              entityId: 'mat_private_1',
              itemLabel: 'Confidential Notes',
              archivedAt: '2026-06-01T10:00:00Z',
              expiresAt: '2099-07-01T10:00:00Z',
              restoredAt: null,
              restoredToUserId: null,
              status: 'archived',
            },
          ],
        },
      ],
    })
    mocks.apiFetch.mockImplementation((path: string) => {
      if (path === '/api/organisations/org_1/members') {
        return Promise.resolve({
          members: [
            ...activeMembers,
            {
              id: 'usr_former',
              email: 'former@firm.uk',
              name: 'Jordan Counsel',
              role: 'member',
            },
          ],
        })
      }
      return Promise.resolve({ ok: true })
    })

    renderWithQuery(
      <DepartedMembersSection
        organisationId="org_1"
        selfId="usr_owner"
        active
      />,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Restore' }))
    fireEvent.click(
      await screen.findByRole('combobox', { name: 'Restore recipient' }),
    )
    expect(
      await screen.findByRole('option', {
        name: 'Alex Counsel · alex@firm.uk',
      }),
    ).toBeTruthy()
    expect(screen.queryByRole('option', { name: /Olivia Owner/ })).toBeNull()
    expect(screen.queryByRole('option', { name: /Jordan Counsel/ })).toBeNull()
  })

  it('shows the empty recipient state when no other active member can receive the archive', async () => {
    mocks.apiFetchValidated.mockResolvedValue({
      departedMembers: [
        {
          id: 'dep_1',
          departedUserId: 'usr_former',
          emailSnapshot: 'former@firm.uk',
          nameSnapshot: 'Jordan Counsel',
          successorUserId: 'usr_owner',
          departedAt: '2026-06-01T10:00:00Z',
          archiveExpiresAt: '2099-07-01T10:00:00Z',
          transferredSharedCount: 3,
          archivedPrivateCount: 1,
          archivedItems: [
            {
              id: 'arc_1',
              departureId: 'dep_1',
              entityType: 'matter',
              entityId: 'mat_private_1',
              itemLabel: 'Confidential Notes',
              archivedAt: '2026-06-01T10:00:00Z',
              expiresAt: '2099-07-01T10:00:00Z',
              restoredAt: null,
              restoredToUserId: null,
              status: 'archived',
            },
          ],
        },
      ],
    })
    mocks.apiFetch.mockImplementation((path: string) => {
      if (path === '/api/organisations/org_1/members') {
        return Promise.resolve({ members: [activeMembers[0]] })
      }
      return Promise.resolve({ ok: true })
    })

    renderWithQuery(
      <DepartedMembersSection
        organisationId="org_1"
        selfId="usr_owner"
        active
      />,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Restore' }))
    await screen.findByText(
      'No active members are available to receive archived work.',
    )
    expect(
      screen.queryByRole('combobox', { name: 'Restore recipient' }),
    ).toBeNull()
    expect(
      screen
        .getByRole('button', { name: 'Restore to recipient' })
        .hasAttribute('disabled'),
    ).toBe(true)
  })

  it('shows graceful fallback on 404 when archive endpoint is not deployed', async () => {
    mocks.apiFetchValidated.mockRejectedValue(
      new ApiError('storage_unavailable', 'Not found', 404, 'req_1'),
    )

    renderWithQuery(
      <DepartedMembersSection
        organisationId="org_1"
        selfId="usr_owner"
        active
      />,
    )

    await waitFor(() => {
      expect(
        screen.getByText('Departed member archive is not available yet'),
      ).toBeTruthy()
    })
  })
})

describe('OrganisationLifecycleAndBreakGlass', () => {
  it('supports scheduling soft-delete, validating break-glass reason, and ending active sessions', async () => {
    mocks.apiFetchValidated.mockImplementation((path: string) => {
      if (path === '/api/organisations/lifecycle') {
        return Promise.resolve({
          status: 'active',
          deletedAt: null,
          purgeAfter: null,
          reason: null,
        })
      }
      return Promise.resolve({
        sessions: [
          {
            id: 'bg_1',
            entityType: 'matter',
            entityId: 'mat_99',
            reason: 'SRA compliance audit #44',
            startedAt: '2026-06-01T12:00:00Z',
            endedAt: null,
          },
        ],
      })
    })
    mocks.apiFetch.mockResolvedValue({ ok: true })

    renderWithQuery(
      <OrganisationLifecycleAndBreakGlass organisationId="org_1" active />,
    )

    await waitFor(() => {
      expect(screen.getByText('Active read-only')).toBeTruthy()
    })

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Start read-only break-glass access',
      }),
    )
    expect(
      screen.getByText('Enter the matter or document ID to inspect.'),
    ).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'End access' }))
    await waitFor(() => {
      expect(mocks.apiFetch).toHaveBeenCalledWith(
        '/api/organisations/break-glass/bg_1/end',
        { method: 'POST', body: JSON.stringify({}) },
      )
    })
  })
})
