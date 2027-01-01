import '@obiter/test-dom'
import { describe, expect, it, beforeEach } from 'bun:test'
import { vi } from '../../../scripts/test/vitest-compat'
import { act, renderHook } from '@testing-library/react'
import { QueryClient } from '@tanstack/react-query'
import {
  createWrapper,
  refetch,
  useAuth,
  useSession,
  verifyBackupCode,
  verifyTotp,
} from './auth-test-support'

beforeEach(() => {
  vi.clearAllMocks()
  refetch.mockResolvedValue(undefined)
  useSession.mockReturnValue({ data: null, isPending: false, refetch })
})

describe('useAuth — two-factor sign-in verification', () => {
  it('verifies a TOTP code and refreshes the session', async () => {
    verifyTotp.mockResolvedValueOnce({ error: null, data: { token: 'tok' } })

    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(new QueryClient()),
    })

    let outcome
    await act(async () => {
      outcome = await result.current.verifyTwoFactorSignIn({ code: '123456' })
    })

    expect(verifyTotp).toHaveBeenCalledWith({ code: '123456' })
    expect(refetch).toHaveBeenCalledTimes(1)
    expect(outcome).toEqual({ ok: true })
  })

  it('verifies a backup code through the backup-code endpoint', async () => {
    verifyBackupCode.mockResolvedValueOnce({
      error: null,
      data: { token: 'tok' },
    })

    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(new QueryClient()),
    })

    await act(async () => {
      await result.current.verifyTwoFactorSignIn({
        code: 'abcd-efgh',
        backupCode: true,
      })
    })

    expect(verifyBackupCode).toHaveBeenCalledWith({ code: 'abcd-efgh' })
    expect(verifyTotp).not.toHaveBeenCalled()
  })
})
