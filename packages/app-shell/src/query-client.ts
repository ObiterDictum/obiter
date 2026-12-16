import { QueryClient } from '@tanstack/react-query'
import { ApiError } from './api'

const NON_RETRYABLE_STATUSES = new Set([
  400, 401, 403, 404, 405, 409, 410, 413, 415, 422,
])

const OBITER_QUERY_STALE_TIME_MS = 30_000
const OBITER_QUERY_MAX_RETRIES = 3

export function shouldRetryQueryError(
  failureCount: number,
  error: unknown,
): boolean {
  if (failureCount >= OBITER_QUERY_MAX_RETRIES) return false
  if (error instanceof ApiError) {
    if (NON_RETRYABLE_STATUSES.has(error.status)) return false
    if (
      error.status >= 400 &&
      error.status < 500 &&
      error.status !== 408 &&
      error.status !== 429
    ) {
      return false
    }
  }
  return true
}

export function createObiterQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: OBITER_QUERY_STALE_TIME_MS,
        retry: (failureCount, error) =>
          shouldRetryQueryError(failureCount, error),
      },
    },
  })
}
