import '@obiter/test-dom'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../scripts/test/vitest-compat'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ModelCallTrace } from '@obiter/contracts'
import { ApiError } from '../api'

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  apiFetchValidated: vi.fn(),
}))

const apiModule = { ...(await import('../api')) }
mock.module('../api', () => ({
  ...apiModule,
  apiFetch: mocks.apiFetch,
  apiFetchValidated: mocks.apiFetchValidated,
}))

const { ModelTraceInspector } = await import('./model-trace-inspector')
const { MatterModelTracesSection } = await import('./matter-model-traces')

const PROMPT_HASH = 'a'.repeat(64)
const OUTPUT_HASH = 'b'.repeat(64)

const SAMPLE_TRACE: ModelCallTrace = {
  id: 'trc_1',
  organisationId: 'org_1',
  userId: 'usr_1',
  matterId: 'mat_1',
  moduleId: 'agent',
  operation: 'draft_clause',
  runId: 'run_1',
  provider: 'openai',
  model: 'gpt-5',
  modelSnapshot: 'gpt-5-2026-01-01',
  routeOwner: 'managed_eu',
  inputDataClass: 'matter_private',
  outputDataClass: 'matter_private',
  promptSha256: PROMPT_HASH,
  outputSha256: OUTPUT_HASH,
  inputTokens: 2000,
  outputTokens: 500,
  cachedTokens: 1500,
  costMicros: 12500,
  latencyMs: 840,
  outcome: 'ok',
  refusalCode: null,
  errorCode: null,
  evidenceIds: ['case_1', 'case_2'],
  verificationPassed: true,
  pseudonymised: true,
  pseudonymMapId: 'pmap_mat_1_v3',
  fallbackUsed: false,
  createdAt: '2026-06-01T12:10:00Z',
}

function renderWithQuery(node: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>{node}</QueryClientProvider>,
  )
}

beforeEach(() => {
  mocks.apiFetch.mockReset()
  mocks.apiFetchValidated.mockReset()
  URL.createObjectURL = vi.fn(() => 'blob:mock-url')
  URL.revokeObjectURL = vi.fn()
  HTMLAnchorElement.prototype.click = vi.fn()
})

afterEach(() => {
  cleanup()
})

describe('ModelTraceInspector', () => {
  it('renders trace metadata, cache hit percentage, badges, and truncated SHA-256 hashes', () => {
    render(<ModelTraceInspector traces={[SAMPLE_TRACE]} />)

    expect(screen.getByText('Agent')).toBeTruthy()
    expect(screen.getByText('draft clause')).toBeTruthy()
    expect(screen.getByText('Managed EU')).toBeTruthy()
    expect(screen.getByText('OK')).toBeTruthy()
    expect(screen.getByText('Pseudonymised')).toBeTruthy()
    expect(screen.getByText('Verified')).toBeTruthy()
    expect(screen.getByText('openai/gpt-5')).toBeTruthy()
    expect(screen.getByText(/75% cached/)).toBeTruthy()
    expect(screen.getByText('2 authorities')).toBeTruthy()

    const promptCode = screen.getByTitle(`Prompt SHA-256: ${PROMPT_HASH}`)
    expect(promptCode.textContent).toBe('aaaaaaaa')
    const outputCode = screen.getByTitle(`Output SHA-256: ${OUTPUT_HASH}`)
    expect(outputCode.textContent).toBe('bbbbbbbb')
    const tokenMapCode = screen.getByTitle(
      'Pseudonym token map ID: pmap_mat_1_v3',
    )
    expect(tokenMapCode.textContent).toBe('pmap_mat_1_v3')
  })

  it('exports an Ed25519-signed AI provenance certificate and reports key ID', async () => {
    mocks.apiFetch.mockResolvedValue({
      version: 'ai-provenance-certificate-v1',
      organisationId: 'org_1',
      matterId: 'mat_1',
      matterName: 'Acme v Smith',
      generatedByUserId: 'usr_1',
      generatedAt: '2026-06-01T12:15:00Z',
      summary: {
        totalCalls: 1,
        pseudonymisedCount: 1,
        fallbackCount: 0,
        totalInputTokens: 2000,
        totalOutputTokens: 500,
        totalCachedTokens: 1500,
        totalCostMicros: 12500,
        verificationPassedCount: 1,
        verificationFailedCount: 0,
      },
      traces: [SAMPLE_TRACE],
      signatureAlgorithm: 'ed25519',
      signatureBase64: 'c2lnbmF0dXJl',
      keyId: 'ed25519_abc123',
    })

    render(<ModelTraceInspector traces={[SAMPLE_TRACE]} matterId="mat_1" />)

    fireEvent.click(screen.getByRole('button', { name: 'Export certificate' }))

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain(
        'Exported Ed25519-signed certificate covering 1 model call',
      )
    })
    expect(screen.getByText('ed25519_abc123')).toBeTruthy()
    expect(mocks.apiFetch).toHaveBeenCalledWith(
      '/api/matters/mat_1/ai-provenance-certificate',
    )
  })

  it('distinguishes an unsigned certificate when server signing is not configured', async () => {
    mocks.apiFetch.mockResolvedValue({
      version: 'ai-provenance-certificate-v1',
      organisationId: 'org_1',
      matterId: 'mat_1',
      generatedByUserId: 'usr_1',
      generatedAt: '2026-06-01T12:15:00Z',
      summary: {
        totalCalls: 0,
        pseudonymisedCount: 0,
        fallbackCount: 0,
        totalInputTokens: 0,
        totalOutputTokens: 0,
        totalCachedTokens: 0,
        totalCostMicros: 0,
        verificationPassedCount: 0,
        verificationFailedCount: 0,
      },
      traces: [],
      signature: null,
      signatureAlgorithm: null,
      signatureBase64: null,
      keyId: null,
    })

    render(<ModelTraceInspector traces={[]} matterId="mat_1" />)

    fireEvent.click(screen.getByRole('button', { name: 'Export certificate' }))

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain(
        'Exported unsigned certificate covering 0 model calls',
      )
    })
  })

  it('renders graceful empty state on MatterModelTracesSection 404', async () => {
    mocks.apiFetchValidated.mockRejectedValue(
      new ApiError('storage_unavailable', 'Not found', 404, 'req_1'),
    )

    renderWithQuery(<MatterModelTracesSection matterId="mat_1" />)

    await waitFor(() => {
      expect(
        screen.getByText('Model trace ledger is not available yet'),
      ).toBeTruthy()
    })
  })
})
