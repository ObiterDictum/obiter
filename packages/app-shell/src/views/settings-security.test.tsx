import '@obiter/test-dom'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../scripts/test/vitest-compat'
import { cleanup, fireEvent, waitFor, within } from '@testing-library/react'
import type { MeResponse } from '@obiter/contracts'

const mocks = vi.hoisted(() => ({
  useCurrentUser: vi.fn(),
  useCreateOrganisation: vi.fn(),
  useRenameOrganisation: vi.fn(),
  useUpdateProfile: vi.fn(),
  useAuth: vi.fn(),
  navigate: vi.fn(),
}))

const organisationMembershipModuleKeys = Object.fromEntries(
  Object.keys(await import('../organisation-membership')).map((key) => [
    key,
    undefined,
  ]),
)
mock.module('../organisation-membership', () =>
  Object.assign(
    { ...organisationMembershipModuleKeys },
    (() => ({
      useOrganisationMembers: () => ({ data: [] }),
      useOrganisationInvites: () => ({ data: [] }),
      useCreateOrganisationInvite: () => ({
        mutateAsync: vi.fn(),
        isPending: false,
      }),
      useRevokeOrganisationInvite: () => ({
        mutateAsync: vi.fn(),
        isPending: false,
      }),
      useRemoveOrganisationMember: () => ({
        mutateAsync: vi.fn(),
        isPending: false,
      }),
      useUpdateOrganisationMemberRole: () => ({
        mutate: vi.fn(),
        isPending: false,
        isError: false,
      }),
      useTransferOrganisationOwnership: () => ({
        mutateAsync: vi.fn(),
        isPending: false,
      }),
      useLeaveOrganisation: () => ({
        mutateAsync: vi.fn(),
        isPending: false,
      }),
    }))(),
  ),
)

const currentUserModule = { ...(await import('../current-user')) }
mock.module('../current-user', () => ({
  ...currentUserModule,
  useCurrentUser: mocks.useCurrentUser,
  useCreateOrganisation: mocks.useCreateOrganisation,
  useRenameOrganisation: mocks.useRenameOrganisation,
  useUpdateProfile: mocks.useUpdateProfile,
}))

const authModule = { ...(await import('../auth')) }
mock.module('../auth', () => ({ ...authModule, useAuth: mocks.useAuth }))

const tanstackReactRouterModule = {
  ...(await import('@tanstack/react-router')),
}
mock.module('@tanstack/react-router', () => ({
  ...tanstackReactRouterModule,
  useNavigate: () => mocks.navigate,
}))

const { OWNER_ME, idleMutation, openSection, renderSettings } =
  await import('./settings-test-support')

function signedIn(user: MeResponse = OWNER_ME) {
  mocks.useCurrentUser.mockReturnValue({ data: user })
  mocks.useCreateOrganisation.mockReturnValue(idleMutation())
  mocks.useRenameOrganisation.mockReturnValue(idleMutation())
  mocks.useUpdateProfile.mockReturnValue(idleMutation())
  mocks.useAuth.mockReturnValue({
    changePassword: vi.fn().mockResolvedValue({ ok: true }),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  signedIn()
})

afterEach(() => {
  cleanup()
})

describe('SettingsRouteView — security', () => {
  async function renderSecurity() {
    renderSettings()
    return openSection('Security')
  }

  it('clears every password field and confirms after a successful change', async () => {
    const changePassword = vi.fn().mockResolvedValue({ ok: true })
    mocks.useAuth.mockReturnValue({ changePassword })
    const security = await renderSecurity()

    fireEvent.change(within(security).getByLabelText('Current password'), {
      target: { value: 'old-secret-value' },
    })
    fireEvent.change(within(security).getByLabelText('New password'), {
      target: { value: 'lengthy-new-secret' },
    })
    fireEvent.change(within(security).getByLabelText('Confirm new password'), {
      target: { value: 'lengthy-new-secret' },
    })
    fireEvent.click(
      within(security).getByRole('button', { name: 'Change password' }),
    )

    await waitFor(() => {
      expect(changePassword).toHaveBeenCalledWith({
        currentPassword: 'old-secret-value',
        newPassword: 'lengthy-new-secret',
      })
    })
    expect(
      within(security).getByLabelText<HTMLInputElement>('Current password')
        .value,
    ).toBe('')
    expect(
      within(security).getByLabelText<HTMLInputElement>('New password').value,
    ).toBe('')
    expect(
      within(security).getByLabelText<HTMLInputElement>('Confirm new password')
        .value,
    ).toBe('')
    expect(await within(security).findByRole('status')).toHaveProperty(
      'textContent',
      'Saved',
    )
  })
})
