import '@obiter/test-dom'
import { beforeEach, describe, expect, it, mock as bunMock } from 'bun:test'
import { vi } from '../../../scripts/test/vitest-compat'
import { act, renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

const mock = vi.hoisted(() => ({
  signInEmail: vi.fn(),
  signUpEmail: vi.fn(),
  signOutFn: vi.fn(),
  sendVerificationEmail: vi.fn(),
  changePasswordFn: vi.fn(),
  useSession: vi.fn(),
  refetch: vi.fn(),
}))

bunMock.module('better-auth/react', () => ({
  createAuthClient: () => ({
    useSession: mock.useSession,
    signIn: { email: mock.signInEmail },
    signUp: { email: mock.signUpEmail },
    signOut: mock.signOutFn,
    sendVerificationEmail: mock.sendVerificationEmail,
    changePassword: mock.changePasswordFn,
  }),
}))

bunMock.module('better-auth/client/plugins', () => ({
  magicLinkClient: () => ({}),
  twoFactorClient: () => ({}),
}))

const { changePasswordFn, useSession, refetch } = mock

const { useAuth } = await import('./auth')

function createWrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  refetch.mockResolvedValue(undefined)
  useSession.mockReturnValue({ data: null, isPending: false, refetch })
})

describe('useAuth — change password', () => {
  it('revokes other sessions and refreshes the session store on success', async () => {
    changePasswordFn.mockResolvedValueOnce({
      error: null,
      data: { token: 'new-token', user: { id: 'usr_1' } },
    })

    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(new QueryClient()),
    })

    let outcome
    await act(async () => {
      outcome = await result.current.changePassword({
        currentPassword: 'current-secret',
        newPassword: 'replacement-secret',
      })
    })

    expect(changePasswordFn).toHaveBeenCalledWith({
      currentPassword: 'current-secret',
      newPassword: 'replacement-secret',
      revokeOtherSessions: true,
    })
    expect(outcome).toEqual({ ok: true })
    expect(refetch).toHaveBeenCalled()
  })
})
