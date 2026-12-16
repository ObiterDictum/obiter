import { describe, expect, it } from 'bun:test'
import { ApiError } from './api'
import { createObiterQueryClient, shouldRetryQueryError } from './query-client'

describe('shouldRetryQueryError', () => {
  it('skips retries immediately for deterministic 4xx ApiErrors', () => {
    const statuses = [400, 401, 403, 404, 405, 409, 410, 413, 415, 422]
    for (const status of statuses) {
      const error = new ApiError(
        'unauthenticated',
        'Client error',
        status,
        'req_1',
      )
      expect(shouldRetryQueryError(0, error)).toBe(false)
    }
  })

  it('retries transient ApiErrors (408, 429, 5xx) up to 3 times', () => {
    for (const status of [408, 429, 500, 502, 503, 504]) {
      const error = new ApiError(
        'storage_unavailable',
        'Transient error',
        status,
        'req_2',
      )
      expect(shouldRetryQueryError(0, error)).toBe(true)
      expect(shouldRetryQueryError(1, error)).toBe(true)
      expect(shouldRetryQueryError(2, error)).toBe(true)
      expect(shouldRetryQueryError(3, error)).toBe(false)
    }
  })

  it('retries network and unknown errors up to 3 times', () => {
    const networkError = new TypeError('Failed to fetch')
    expect(shouldRetryQueryError(0, networkError)).toBe(true)
    expect(shouldRetryQueryError(2, networkError)).toBe(true)
    expect(shouldRetryQueryError(3, networkError)).toBe(false)
  })
})

describe('createObiterQueryClient', () => {
  it('configures 30s staleTime and retry policy', () => {
    const client = createObiterQueryClient()
    const defaults = client.getDefaultOptions().queries
    expect(defaults?.staleTime).toBe(30_000)
    expect(typeof defaults?.retry).toBe('function')
    if (typeof defaults?.retry === 'function') {
      expect(
        defaults.retry(
          0,
          new ApiError('matter_not_found', 'Not found', 404, 'req_3'),
        ),
      ).toBe(false)
      expect(defaults.retry(0, new Error('network'))).toBe(true)
      expect(defaults.retry(3, new Error('network'))).toBe(false)
    }
  })
})
