import '@obiter/test-dom'
import { describe, expect, it, beforeEach } from 'bun:test'
import { vi } from '../../../scripts/test/vitest-compat'
import { act, renderHook } from '@testing-library/react'
import { QueryClient } from '@tanstack/react-query'
import type { MeResponse } from '@obiter/contracts'
import {
  createWrapper,
  refetch,
  signInEmail,
  signOutFn,
  useAuth,
  useSession,
} from './auth-test-support'

beforeEach(() => {
  vi.clearAllMocks()
  refetch.mockResolvedValue(undefined)
  useSession.mockReturnValue({ data: null, isPending: false, refetch })
})

describe('useAuth — sign-in success/failure', () => {
  it('returns ok on a successful email/password sign-in', async () => {
    signInEmail.mockResolvedValueOnce({
      error: null,
      data: { token: 'tok', user: { id: 'usr_1' } },
    })

    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(new QueryClient()),
    })

    let outcome
    await act(async () => {
      outcome = await result.current.signInWithEmail({
        email: 'lex@obiter.dev',
        password: 'obiter-dev',
      })
    })

    expect(signInEmail).toHaveBeenCalledWith({
      email: 'lex@obiter.dev',
      password: 'obiter-dev',
    })
    expect(outcome).toEqual({ ok: true })
  })

  it('asks for the second factor when the server returns a two-factor redirect', async () => {
    signInEmail.mockResolvedValueOnce({
      error: null,
      data: { twoFactorRedirect: true, twoFactorMethods: ['totp'] },
    })

    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(new QueryClient()),
    })

    let outcome
    await act(async () => {
      outcome = await result.current.signInWithEmail({
        email: 'staff@obiter.dev',
        password: 'obiter-dev',
      })
    })

    expect(outcome).toEqual({ ok: true, twoFactor: true })
    expect(refetch).not.toHaveBeenCalled()
  })
})

describe('useAuth — signOut clears the current-user cache', () => {
  it('removes the cached /api/me so account-switching does not gate on the prior user', async () => {
    const client = new QueryClient()
    const cachedMe: MeResponse = {
      user: {
        id: 'usr_1',
        email: 'lex@obiter.dev',
        name: 'Lex',
        role: 'owner',
      },
      organisation: { id: 'org_1', name: 'Obiter', plan: 'private_beta' },
    }
    client.setQueryData(['current-user'], cachedMe)
    expect(client.getQueryData(['current-user'])).toBeTruthy()

    signOutFn.mockResolvedValueOnce({})

    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(client),
    })

    await act(async () => {
      await result.current.signOut()
    })

    expect(signOutFn).toHaveBeenCalledOnce()
    expect(client.getQueryData(['current-user'])).toBeUndefined()
  })

  it('does not destroy stored drafts when the sign-out request fails', async () => {
    window.localStorage.setItem(
      'obiter.document-draft.1.org_1.usr_1.doc_1.tab_1',
      'keep me',
    )
    signOutFn.mockRejectedValueOnce(new Error('network'))

    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(new QueryClient()),
    })

    await expect(
      Promise.resolve(
        act(async () => {
          await result.current.signOut()
        }),
      ),
    ).rejects.toThrow('network')

    expect(
      window.localStorage.getItem(
        'obiter.document-draft.1.org_1.usr_1.doc_1.tab_1',
      ),
    ).toBe('keep me')
  })

  it('does not destroy stored drafts when sign-out returns an error result', async () => {
    window.localStorage.setItem(
      'obiter.document-draft.1.org_1.usr_1.doc_1.tab_1',
      'keep me',
    )
    signOutFn.mockResolvedValueOnce({ error: { message: 'unavailable' } })

    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(new QueryClient()),
    })

    await expect(
      Promise.resolve(
        act(async () => {
          await result.current.signOut()
        }),
      ),
    ).rejects.toThrow('unavailable')

    expect(
      window.localStorage.getItem(
        'obiter.document-draft.1.org_1.usr_1.doc_1.tab_1',
      ),
    ).toBe('keep me')
  })
})
