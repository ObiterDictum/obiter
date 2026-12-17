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

const mocks = vi.hoisted(() => ({
  createInvite: vi.fn(),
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

const { InviteMemberForm } = await import('./settings-invites')

function renderWithQuery(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  )
}

async function chooseOption(label: string, optionLabel: string) {
  fireEvent.click(screen.getByRole('combobox', { name: label }))
  const option = await screen.findByRole('option', { name: optionLabel })
  fireEvent.focus(option)
  fireEvent.click(option)
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
})

describe('InviteMemberForm module permissions', () => {
  it('omits modulePermissions when all modules are left on Inherit', async () => {
    mocks.createInvite.mockResolvedValue({ id: 'inv_1' })

    renderWithQuery(<InviteMemberForm organisationId="org_1" role="owner" />)

    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'clerk@ashcombe.example' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send invite' }))

    await waitFor(() => {
      expect(mocks.createInvite).toHaveBeenCalledWith({
        email: 'clerk@ashcombe.example',
        role: 'member',
        legalRoleAttested: false,
      })
    })
  })

  it('submits selected allow and deny modulePermissions and omits modules reset to Inherit', async () => {
    mocks.createInvite.mockResolvedValue({ id: 'inv_2' })

    renderWithQuery(<InviteMemberForm organisationId="org_1" role="admin" />)

    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'counsel@ashcombe.example' },
    })

    const toggle = screen.getByRole('button', {
      name: 'Module permissions (optional)',
    })
    fireEvent.click(toggle)

    await chooseOption('Initial module access for Verify', 'Allow')
    await chooseOption('Initial module access for Agent', 'Deny')
    await chooseOption('Initial module access for Redact', 'Allow')
    await chooseOption('Initial module access for Redact', 'Inherit')

    expect(
      screen.getByRole('button', {
        name: 'Module permissions (2 customised)',
      }),
    ).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Send invite' }))

    await waitFor(() => {
      expect(mocks.createInvite).toHaveBeenCalledWith({
        email: 'counsel@ashcombe.example',
        role: 'member',
        legalRoleAttested: false,
        modulePermissions: [
          { moduleId: 'verify', effect: 'allow' },
          { moduleId: 'agent', effect: 'deny' },
        ],
      })
    })

    expect(
      screen.getByRole('button', {
        name: 'Module permissions (optional)',
      }),
    ).toBeTruthy()
  })
})
