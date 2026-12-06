import '@obiter/test-dom'
import { verifyTotp } from './auth-test-support'
import { afterEach, expect, it, mock, spyOn } from 'bun:test'
import {
  useMutation,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query'
import type { ReactNode } from 'react'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { useCreateOrganisationInvite } from './organisation-membership'
import { staffBuzzInviteMutationOptions } from './staff'
import { StaffStepUpProvider } from './staff-step-up'

function stepUpRequired() {
  return Response.json(
    {
      error: {
        code: 'release_step_up_required',
        message: 'Fresh two-factor verification is required.',
        requestId: 'req_test',
      },
    },
    { status: 403 },
  )
}

function inviteResponse() {
  return Response.json({
    url: 'https://buzz.example/invite/synthetic',
    expiresAt: '2026-11-20T09:00:00.000Z',
  })
}

function InviteMutation() {
  const invite = useMutation(staffBuzzInviteMutationOptions())
  return (
    <>
      <button type="button" onClick={() => invite.mutate()}>
        Create invite
      </button>
      {invite.isSuccess ? <p>{invite.data.url}</p> : null}
      {invite.isError ? <p>{invite.error.message}</p> : null}
    </>
  )
}

function OrganisationInviteMutation() {
  const invite = useCreateOrganisationInvite('org_staff')
  return (
    <>
      <button
        type="button"
        onClick={() =>
          invite.mutate({
            email: 'invitee@synthetic.test',
            role: 'member',
            legalRoleAttested: true,
          })
        }
      >
        Send invite
      </button>
      {invite.isSuccess ? <p>Invite sent</p> : null}
    </>
  )
}

function renderWithStepUp(
  children: ReactNode,
  respond: (attempt: number) => Response,
  loadDialog?: () => Promise<typeof import('./staff-step-up-dialog')>,
) {
  let attempts = 0
  const paths: string[] = []
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: Parameters<typeof fetch>[0]) => {
        attempts += 1
        paths.push(String(input))
        return respond(attempts)
      },
      { preconnect: fetch.preconnect },
    ),
  )
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <StaffStepUpProvider loadDialog={loadDialog}>
        {children}
      </StaffStepUpProvider>
    </QueryClientProvider>,
  )
  return {
    attempts: () => attempts,
    paths,
  }
}

function renderInvite(respond: (attempt: number) => Response) {
  return renderWithStepUp(<InviteMutation />, respond)
}

afterEach(() => {
  cleanup()
  mock.restore()
  verifyTotp.mockReset()
})

it('prompts after the step-up error, verifies the code and retries the mutation once', async () => {
  verifyTotp.mockResolvedValueOnce({ error: null, data: { token: 'tok' } })
  const server = renderInvite((attempt) =>
    attempt === 1 ? stepUpRequired() : inviteResponse(),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Create invite' }))
  const dialog = await screen.findByRole('dialog', {
    name: 'Confirm staff action',
  })
  expect(server.attempts()).toBe(1)
  expect(verifyTotp).not.toHaveBeenCalled()
  fireEvent.change(within(dialog).getByLabelText('Authenticator code'), {
    target: { value: '123456' },
  })
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Verify and retry' }),
  )
  expect(
    await screen.findByText('https://buzz.example/invite/synthetic'),
  ).toBeTruthy()
  expect(verifyTotp).toHaveBeenCalledWith({ code: '123456' })
  expect(server.attempts()).toBe(2)
  expect(
    screen.queryByRole('dialog', { name: 'Confirm staff action' }),
  ).toBeNull()
})

it('does not verify or retry when the step-up prompt is cancelled', async () => {
  const server = renderInvite(() => stepUpRequired())
  fireEvent.click(screen.getByRole('button', { name: 'Create invite' }))
  const dialog = await screen.findByRole('dialog', {
    name: 'Confirm staff action',
  })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
  expect(
    await screen.findByText('Fresh two-factor verification is required.'),
  ).toBeTruthy()
  expect(server.attempts()).toBe(1)
  expect(verifyTotp).not.toHaveBeenCalled()
  expect(
    screen.queryByRole('dialog', { name: 'Confirm staff action' }),
  ).toBeNull()
})

it('keeps the prompt open and does not retry after a wrong code', async () => {
  verifyTotp.mockResolvedValueOnce({
    error: { code: 'INVALID_CODE', message: 'Invalid code' },
    data: null,
  })
  const server = renderInvite((attempt) =>
    attempt === 1 ? stepUpRequired() : inviteResponse(),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Create invite' }))
  const dialog = await screen.findByRole('dialog', {
    name: 'Confirm staff action',
  })
  fireEvent.change(within(dialog).getByLabelText('Authenticator code'), {
    target: { value: '000000' },
  })
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Verify and retry' }),
  )
  expect(
    await within(dialog).findByText(
      'That code is not correct. Check it and try again.',
    ),
  ).toBeTruthy()
  expect(server.attempts()).toBe(1)
  expect(
    screen.getByRole('dialog', { name: 'Confirm staff action' }),
  ).toBeTruthy()
})

it('settles the mutation when the step-up prompt cannot load', async () => {
  const server = renderWithStepUp(
    <InviteMutation />,
    () => stepUpRequired(),
    async () => {
      throw new Error('chunk missing')
    },
  )
  fireEvent.click(screen.getByRole('button', { name: 'Create invite' }))
  expect(
    await screen.findByText(
      'Could not load the staff step-up prompt. Try again.',
    ),
  ).toBeTruthy()
  expect(server.attempts()).toBe(1)
  expect(verifyTotp).not.toHaveBeenCalled()
  expect(
    screen.queryByRole('dialog', { name: 'Confirm staff action' }),
  ).toBeNull()
})

it('keeps the prompt open and does not retry when verification fails to reach the server', async () => {
  verifyTotp.mockRejectedValueOnce(new Error('network down'))
  const server = renderInvite((attempt) =>
    attempt === 1 ? stepUpRequired() : inviteResponse(),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Create invite' }))
  const dialog = await screen.findByRole('dialog', {
    name: 'Confirm staff action',
  })
  fireEvent.change(within(dialog).getByLabelText('Authenticator code'), {
    target: { value: '123456' },
  })
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Verify and retry' }),
  )
  expect(await within(dialog).findByText('network down')).toBeTruthy()
  expect(server.attempts()).toBe(1)
  expect(
    screen.getByRole('dialog', { name: 'Confirm staff action' }),
  ).toBeTruthy()
})

it('retries an invitation into the staff organisation after step-up verification', async () => {
  verifyTotp.mockResolvedValueOnce({ error: null, data: { token: 'tok' } })
  const server = renderWithStepUp(<OrganisationInviteMutation />, (attempt) =>
    attempt === 1
      ? stepUpRequired()
      : Response.json({
          invite: {
            id: 'inv_1',
            organisationId: 'org_staff',
            email: 'invitee@synthetic.test',
            role: 'member',
            expiresAt: '2026-12-13T12:00:00.000Z',
            createdBy: 'u_staff',
            createdAt: '2026-12-06T12:00:00.000Z',
          },
        }),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Send invite' }))
  const dialog = await screen.findByRole('dialog', {
    name: 'Confirm staff action',
  })
  fireEvent.change(within(dialog).getByLabelText('Authenticator code'), {
    target: { value: '123456' },
  })
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Verify and retry' }),
  )
  expect(await screen.findByText('Invite sent')).toBeTruthy()
  expect(server.attempts()).toBe(2)
  expect(
    server.paths.every((path) =>
      path.endsWith('/api/organisations/org_staff/invites'),
    ),
  ).toBe(true)
})
