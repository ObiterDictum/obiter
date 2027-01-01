import '@obiter/test-dom'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../scripts/test/vitest-compat'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiError } from '../api'

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  navigate: vi.fn(),
  resendVerificationEmail: vi.fn(),
  signOut: vi.fn(),
  refreshSessionAfterAuth: vi.fn(),
  session: null as {
    user: { id: string; email?: string }
    session: { id: string }
  } | null,
  isPending: false,
  search: { token: 'invite-token' } as { token?: string },
}))

const apiModule = { ...(await import('../api')) }
mock.module('../api', () => ({ ...apiModule, apiFetch: mocks.apiFetch }))

const authModuleKeys = Object.fromEntries(
  Object.keys(await import('../auth')).map((key) => [key, undefined]),
)
mock.module('../auth', () =>
  Object.assign(
    { ...authModuleKeys },
    (() => ({
      useAuth: () => ({
        session: mocks.session,
        isPending: mocks.isPending,
        signInWithEmail: vi.fn(),
        requestMagicLink: vi.fn(),
        requestPasswordReset: vi.fn(),
        resetPassword: vi.fn(),
        resendVerificationEmail: mocks.resendVerificationEmail,
        signOut: mocks.signOut,
        refreshSessionAfterAuth: mocks.refreshSessionAfterAuth,
      }),
    }))(),
  ),
)

const tanstackReactRouterModuleKeys = Object.fromEntries(
  Object.keys(await import('@tanstack/react-router')).map((key) => [
    key,
    undefined,
  ]),
)
mock.module('@tanstack/react-router', () =>
  Object.assign(
    { ...tanstackReactRouterModuleKeys },
    (() => ({
      useNavigate: () => mocks.navigate,
      useSearch: () => mocks.search,
      Link: ({
        children,
        to,
        search,
        className,
      }: {
        children: ReactNode
        to?: string
        search?: { token?: string }
        className?: string
      }) => {
        const href =
          typeof to === 'string'
            ? search?.token
              ? `${to}?token=${search.token}`
              : to
            : '#'
        return (
          <a href={href} className={className}>
            {children}
          </a>
        )
      },
    }))(),
  ),
)

const { AcceptInviteRouteView } = await import('./accept-invite')
await import('./account-setup-form')

const preview = {
  organisationName: 'North Chambers',
  invitedByName: 'Ada Owner',
  matchesSessionEmail: true,
  invitedEmail: 'invitee@example.com',
  canRegister: false,
  hasAccount: false,
}

function mockApi(options?: {
  preview?: typeof preview | ApiError
  accept?: unknown | ApiError
}) {
  const previewResult = options?.preview ?? preview
  mocks.apiFetch.mockImplementation(async (input: string) => {
    if (String(input).includes('/api/invites/preview')) {
      if (previewResult instanceof ApiError) throw previewResult
      return previewResult
    }
    if (options?.accept instanceof ApiError) throw options.accept
    return options?.accept ?? { organisationId: 'org_1', role: 'member' }
  })
}

function renderAccept(
  platform: 'web' | 'desktop' = 'web',
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  return render(
    <QueryClientProvider client={client}>
      <AcceptInviteRouteView platform={platform} />
    </QueryClientProvider>,
  )
}

describe('AcceptInviteRouteView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.session = null
    mocks.isPending = false
    mocks.search = { token: 'invite-token' }
    mockApi()
  })

  afterEach(() => {
    cleanup()
  })

  it('registers an eligible new invitee using the read-only invited email', async () => {
    mockApi({ preview: { ...preview, canRegister: true } })
    const client = new QueryClient()
    client.setQueryData(['current-user'], null)
    renderAccept('web', client)

    const button = await screen.findByRole('button', {
      name: 'Create account and join',
    })
    expect(
      screen.getByRole('heading', { name: 'Join North Chambers' }),
    ).toBeTruthy()
    expect(screen.getByText('Ada Owner invited you')).toBeTruthy()
    expect(
      screen.getByLabelText('Invited email').getAttribute('readonly'),
    ).not.toBeNull()
    expect(screen.getByDisplayValue('invitee@example.com')).toBeTruthy()
    expect(screen.queryByRole('link', { name: /request access/i })).toBeNull()

    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: '  Invitee Name  ' },
    })
    fireEvent.change(screen.getByLabelText('Password', { exact: true }), {
      target: { value: 'example-password' },
    })
    fireEvent.change(screen.getByLabelText('Confirm password'), {
      target: { value: 'different-password' },
    })
    fireEvent.click(button)
    expect(screen.getByRole('alert').textContent).toBe(
      'Passwords do not match.',
    )
    expect(mocks.apiFetch).toHaveBeenCalledTimes(1)

    fireEvent.change(screen.getByLabelText('Confirm password'), {
      target: { value: 'example-password' },
    })
    fireEvent.click(button)
    await waitFor(() => {
      expect(mocks.apiFetch).toHaveBeenCalledWith('/api/auth/sign-up/invite', {
        method: 'POST',
        body: JSON.stringify({
          token: 'invite-token',
          name: 'Invitee Name',
          password: 'example-password',
        }),
      })
      expect(mocks.refreshSessionAfterAuth).toHaveBeenCalledTimes(1)
      expect(client.getQueryState(['current-user'])?.isInvalidated).toBe(true)
      expect(mocks.navigate).toHaveBeenCalledWith({ to: '/' })
    })
  })

  it('accepts the invite and routes home when signed in', async () => {
    mocks.session = {
      user: { id: 'usr_1', email: 'ada@obiter.dev' },
      session: { id: 'ses_1' },
    }
    mocks.navigate.mockResolvedValueOnce(undefined)

    renderAccept()
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /accept invite/i }),
      ).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: /accept invite/i }))

    await waitFor(() => {
      expect(mocks.apiFetch).toHaveBeenCalledWith('/api/invites/accept', {
        method: 'POST',
        body: JSON.stringify({ token: 'invite-token' }),
      })
      expect(mocks.navigate).toHaveBeenCalledWith({ to: '/' })
    })
  })

  it('hides Accept and offers to switch account when the invite is for another email', async () => {
    mocks.session = {
      user: { id: 'usr_1', email: 'other@obiter.dev' },
      session: { id: 'ses_1' },
    }
    mockApi({ preview: { ...preview, matchesSessionEmail: false } })

    renderAccept()
    await screen.findByText(/sent to a different email address/i)

    expect(screen.queryByRole('button', { name: /accept invite/i })).toBeNull()
    fireEvent.click(
      screen.getByRole('button', { name: /sign out and switch account/i }),
    )
    await waitFor(() => {
      expect(mocks.signOut).toHaveBeenCalledOnce()
      expect(mocks.navigate).toHaveBeenCalledWith({
        to: '/sign-in',
        search: { token: 'invite-token' },
      })
    })
  })
})
