import { expectRejection } from '../../../scripts/test/expect-rejection'
import { describe, it } from 'bun:test'
import { vi } from '../../../scripts/test/vitest-compat'
import { isRedirect } from '@tanstack/react-router'
import { ApiError } from './api'
import { guardAuth } from './route-loaders'

const settingsLocation = { href: '/settings?section=security' }

describe('guardAuth', () => {
  it('throws a router redirect to /sign-in on an unauthenticated ApiError (not swallowed)', async () => {
    const run = vi
      .fn()
      .mockRejectedValue(
        new ApiError('unauthenticated', 'Sign in is required.', 401, 'req_1'),
      )

    await expectRejection(
      guardAuth(settingsLocation, run),
      (error: unknown) => {
        if (!isRedirect(error)) return false
        const opts = (error as { options?: { to?: string } }).options
        return opts?.to === '/sign-in'
      },
    )
  })
})
