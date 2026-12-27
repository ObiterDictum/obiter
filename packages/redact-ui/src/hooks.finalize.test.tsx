import '@obiter/test-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../scripts/test/vitest-compat'

import type { FinalizeResponse, RedactionRun, RedetectResponse } from './types'

const apiFetch = vi.hoisted(() => vi.fn())

const { ApiError, isApiNotFound } = await import('@obiter/app-shell')
const obiterAppShellModuleKeys = Object.fromEntries(
  Object.keys(await import('@obiter/app-shell')).map((key) => [key, undefined]),
)
mock.module('@obiter/app-shell', () =>
  Object.assign(
    { ...obiterAppShellModuleKeys },
    (() => ({
      ApiError,
      isApiNotFound,
      apiFetch: (...args: unknown[]) => apiFetch(...args),
    }))(),
  ),
)

const { useFinalizeRun, useRedetectRun, useRedactionRun, useRetryDetection } =
  await import('./hooks')

const baseRun: RedactionRun = {
  id: 'red_1',
  matterId: null,
  matterName: null,
  documentId: null,
  documentVersionId: null,
  sourceFilename: 'note.txt',
  status: 'ready_for_review',
  policyMode: 'internal_ai_minimisation',
  spans: [],
  decisions: {},
  summary: {
    totalSpans: 0,
    byCategory: {
      person_name: 0,
      email: 0,
      phone: 0,
      address: 0,
      date: 0,
      government_id: 0,
      account_number: 0,
      passport: 0,
      drivers_license: 0,
      url: 0,
      ip_address: 0,
      national_insurance: 0,
      case_reference: 0,
      organisation_name: 0,
      secret: 0,
    },
    bySource: { rampartModel: 0, rampartDeterministic: 0, ukSupplement: 0 },
    reviewedCount: 0,
    unreviewedCount: 0,
  },
  outputId: null,
  detectorVersion: null,
  detectionMode: 'model+supplement',
  replacesRunId: null,
  replacementRunId: null,
  returnedDocumentVersionId: null,
  createdAt: '2026-07-09T00:00:00.000Z',
  updatedAt: '2026-07-09T00:00:00.000Z',
}

function createWrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

beforeEach(() => {
  apiFetch.mockReset()
})

describe('detection jobs', () => {
  it('polls a detecting run until ready and stops after completion', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    apiFetch
      .mockResolvedValueOnce({ run: { ...baseRun, status: 'detecting' } })
      .mockResolvedValue({ run: baseRun })
    vi.useFakeTimers()
    const passTime = (ms: number) =>
      act(async () => {
        for (let passed = 0; passed < ms; passed += 10) {
          vi.advanceTimersByTime(10)
          await Promise.resolve()
        }
      })
    try {
      const view = renderHook(() => useRedactionRun('red_1'), {
        wrapper: createWrapper(client),
      })
      await passTime(100)
      expect(view.result.current.data?.status).toBe('detecting')
      await passTime(2_000)
      expect(view.result.current.data?.status).toBe('ready_for_review')
      expect(apiFetch).toHaveBeenCalledTimes(2)
      await passTime(10_000)
      expect(apiFetch).toHaveBeenCalledTimes(2)
      view.unmount()
      client.clear()
    } finally {
      vi.useRealTimers()
    }
  })

  it('replaces the failed detail cache with the queued run after retry', async () => {
    const client = new QueryClient()
    client.setQueryData(['redaction-run', 'red_1'], {
      ...baseRun,
      status: 'failed',
    })
    apiFetch.mockResolvedValueOnce({ run: { ...baseRun, status: 'detecting' } })
    const view = renderHook(() => useRetryDetection('red_1'), {
      wrapper: createWrapper(client),
    })
    await act(async () => {
      await view.result.current.mutateAsync()
    })
    expect(apiFetch).toHaveBeenCalledWith('/api/redaction-runs/red_1/retry', {
      method: 'POST',
    })
    expect(
      client.getQueryData<RedactionRun>(['redaction-run', 'red_1'])?.status,
    ).toBe('detecting')
    view.unmount()
    client.clear()
  })
})

describe('useFinalizeRun cache updates', () => {
  it('writes the finalized run into the detail cache and invalidates list/output keys', async () => {
    const client = new QueryClient()
    client.setQueryData(['redaction-run', 'red_1'], baseRun)
    client.setQueryData(['redaction-runs'], { runs: [baseRun] })

    const finalized: RedactionRun = {
      ...baseRun,
      status: 'finalized',
      outputId: 'out_1',
      updatedAt: '2026-07-09T00:01:00.000Z',
    }
    const response: FinalizeResponse = {
      run: finalized,
      output: {
        id: 'out_1',
        objectKey: 'org/x/outputs/out_1',
        outputType: 'redaction_output',
      },
      warnings: { unreviewedSpanIds: [] },
    }
    apiFetch.mockResolvedValueOnce(response)

    const invalidateSpy = vi.spyOn(client, 'invalidateQueries')

    const { result } = renderHook(() => useFinalizeRun('red_1'), {
      wrapper: createWrapper(client),
    })

    await act(async () => {
      result.current.mutate({ outputMode: 'redacted' })
    })

    await waitFor(() => {
      expect(client.getQueryData(['redaction-run', 'red_1'])).toEqual(finalized)
    })

    expect(apiFetch).toHaveBeenCalledWith(
      '/api/redaction-runs/red_1/finalize',
      {
        method: 'POST',
        body: JSON.stringify({ outputMode: 'redacted' }),
      },
    )
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ['redaction-run', 'red_1'],
    })
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ['redaction-run-output', 'red_1'],
    })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['redaction-runs'] })
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ['document-redaction-runs'],
    })
  })
})

describe('useRedetectRun cache updates', () => {
  it('seeds the replacement cache and invalidates the source and list keys', async () => {
    const client = new QueryClient()
    const replacement: RedactionRun = {
      ...baseRun,
      id: 'red_2',
      replacesRunId: 'red_1',
    }
    const response: RedetectResponse = {
      run: replacement,
      redetectedFromRunId: 'red_1',
    }
    apiFetch.mockResolvedValueOnce(response)
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries')
    const { result } = renderHook(() => useRedetectRun('red_1'), {
      wrapper: createWrapper(client),
    })

    await act(async () => {
      result.current.mutate()
    })

    await waitFor(() => {
      expect(client.getQueryData(['redaction-run', 'red_2'])).toEqual(
        replacement,
      )
    })
    expect(apiFetch).toHaveBeenCalledWith(
      '/api/redaction-runs/red_1/redetect',
      { method: 'POST' },
    )
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ['redaction-run', 'red_1'],
    })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['redaction-runs'] })
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ['document-redaction-runs'],
    })
  })
})
