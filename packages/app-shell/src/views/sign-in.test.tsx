import '@obiter/test-dom'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../scripts/test/vitest-compat'

const authMocks = vi.hoisted(() => ({
  signInWithEmail: vi.fn(),
  verifyTwoFactorSignIn: vi.fn(),
  requestMagicLink: vi.fn(),
  navigate: vi.fn(),
  resendVerificationEmail: vi.fn(),
}))

const searchState = vi.hoisted(() => ({
  token: undefined as string | undefined,
  redirect: undefined as string | undefined,
}))

const authModuleKeys = Object.fromEntries(
  Object.keys(await import('../auth')).map((key) => [key, undefined]),
)
mock.module('../auth', () =>
  Object.assign(
    { ...authModuleKeys },
    (() => ({
      useAuth: () => ({
        session: null,
        isPending: false,
        signInWithEmail: authMocks.signInWithEmail,
        verifyTwoFactorSignIn: authMocks.verifyTwoFactorSignIn,
        requestMagicLink: authMocks.requestMagicLink,
        requestPasswordReset: vi.fn(),
        resetPassword: vi.fn(),
        resendVerificationEmail: authMocks.resendVerificationEmail,
        signOut: vi.fn(),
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
      useNavigate: () => authMocks.navigate,
      useSearch: () => ({
        ...(searchState.token ? { token: searchState.token } : {}),
        ...(searchState.redirect ? { redirect: searchState.redirect } : {}),
      }),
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

const { SignInRouteView } = await import('./sign-in')

function fillPasswordForm(email: string, password: string) {
  const emailInput = screen.getByRole('textbox', { name: 'Email' })
  const passwordInput = document.querySelector(
    'input[type="password"]',
  ) as HTMLInputElement
  fireEvent.change(emailInput, { target: { value: email } })
  fireEvent.change(passwordInput, { target: { value: password } })
}

describe('SignInRouteView — password submit outcomes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    searchState.token = undefined
    searchState.redirect = undefined
  })

  afterEach(() => {
    cleanup()
  })

  it('navigates to Home on successful sign-in', async () => {
    authMocks.signInWithEmail.mockResolvedValueOnce({ ok: true })
    authMocks.navigate.mockResolvedValueOnce(undefined)

    render(<SignInRouteView platform="web" />)
    fillPasswordForm('livetest@example.com', 'SuperSecret123!')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Sign in/i }))
    })

    await waitFor(() => {
      expect(authMocks.navigate).toHaveBeenCalledWith({ to: '/' })
    })
    expect(screen.queryByText(/Sign-in failed/i)).toBeNull()
  })

  it('verifies a TOTP code on the second step and navigates home', async () => {
    authMocks.signInWithEmail.mockResolvedValueOnce({
      ok: true,
      twoFactor: true,
    })
    authMocks.verifyTwoFactorSignIn.mockResolvedValueOnce({ ok: true })
    authMocks.navigate.mockResolvedValueOnce(undefined)

    render(<SignInRouteView platform="web" />)
    fillPasswordForm('staff@obiter.dev', 'correct-password')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Sign in/i }))
    })
    await waitFor(() => {
      expect(screen.getByLabelText('Authentication code')).toBeTruthy()
    })

    fireEvent.change(screen.getByLabelText('Authentication code'), {
      target: { value: '123456' },
    })
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Verify and sign in' }),
      )
    })

    await waitFor(() => {
      expect(authMocks.verifyTwoFactorSignIn).toHaveBeenCalledWith({
        code: '123456',
        backupCode: false,
        trustDevice: false,
      })
    })
    await waitFor(() => {
      expect(authMocks.navigate).toHaveBeenCalledWith({ to: '/' })
    })
  })

  it('passes an invite accept callbackURL when magic-link sign-in has a token', async () => {
    searchState.token = 'invite-token'
    authMocks.requestMagicLink.mockResolvedValueOnce({ ok: true })

    render(<SignInRouteView platform="web" />)
    fireEvent.click(screen.getByRole('button', { name: /email link/i }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), {
      target: { value: 'lex@obiter.dev' },
    })
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: /send sign-in link/i }),
      )
    })

    await waitFor(() => {
      expect(authMocks.requestMagicLink).toHaveBeenCalledWith(
        'lex@obiter.dev',
        `${window.location.origin}/invites/accept?token=invite-token`,
      )
    })
  })
})
