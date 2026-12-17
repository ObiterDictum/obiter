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
import type { MeResponse, ModelCallTrace } from '@obiter/contracts'
import { ApiError } from '../api'
import { SETTINGS_SECTIONS, settingsSectionFrom } from '../settings-sections'

const mocks = vi.hoisted(() => ({
  apiFetchValidated: vi.fn(),
  apiFetchBlob: vi.fn(),
}))

const apiModule = { ...(await import('../api')) }
mock.module('../api', () => ({
  ...apiModule,
  apiFetchValidated: mocks.apiFetchValidated,
  apiFetchBlob: mocks.apiFetchBlob,
}))

const { ModelTracesSection, buildModelTracesUrl } =
  await import('./settings-model-traces')

const OWNER_ME: MeResponse = {
  user: {
    id: 'usr_owner',
    email: 'owner@firm.uk',
    name: 'Alice Owner',
    role: 'owner',
  },
  organisation: {
    id: 'org_1',
    name: 'Chambers LLP',
    plan: 'modular',
  },
}

const MEMBER_ME: MeResponse = {
  ...OWNER_ME,
  user: {
    ...OWNER_ME.user,
    id: 'usr_member',
    role: 'member',
  },
}

const SAMPLE_TRACE: ModelCallTrace = {
  id: 'trc_2',
  organisationId: 'org_1',
  userId: 'usr_owner',
  matterId: 'mat_1',
  moduleId: 'redact',
  operation: 'detect_pii',
  runId: 'red_1',
  provider: 'rampart',
  model: 'rampart-onnx-v1',
  modelSnapshot: null,
  routeOwner: 'managed_eu',
  inputDataClass: 'matter_private',
  outputDataClass: 'matter_private',
  promptSha256: 'c'.repeat(64),
  outputSha256: 'd'.repeat(64),
  inputTokens: 1200,
  outputTokens: 120,
  cachedTokens: 0,
  costMicros: 0,
  latencyMs: 95,
  outcome: 'ok',
  refusalCode: null,
  errorCode: null,
  evidenceIds: [],
  verificationPassed: null,
  pseudonymised: false,
  fallbackUsed: true,
  createdAt: '2026-06-02T09:30:00Z',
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
  mocks.apiFetchValidated.mockReset()
  mocks.apiFetchBlob.mockReset()
  URL.createObjectURL = vi.fn(() => 'blob:mock-csv')
  URL.revokeObjectURL = vi.fn()
  HTMLAnchorElement.prototype.click = vi.fn()
})

afterEach(() => {
  cleanup()
})

describe('buildModelTracesUrl', () => {
  it('omits default filters and appends active filters and CSV format', () => {
    expect(
      buildModelTracesUrl({
        moduleId: 'all',
        routeOwner: 'all',
        outcome: 'all',
        provider: '',
      }),
    ).toBe('/api/organisations/model-traces')

    expect(
      buildModelTracesUrl(
        {
          moduleId: 'redact',
          routeOwner: 'managed_eu',
          outcome: 'ok',
          provider: 'rampart',
        },
        'csv',
      ),
    ).toBe(
      '/api/organisations/model-traces?moduleId=redact&routeOwner=managed_eu&outcome=ok&provider=rampart&format=csv',
    )
  })
})

describe('ModelTracesSection', () => {
  it('renders traces and downloads filtered CSV for owners', async () => {
    mocks.apiFetchValidated.mockResolvedValue({
      traces: [SAMPLE_TRACE],
      nextCursor: null,
    })
    mocks.apiFetchBlob.mockResolvedValue(
      new Blob(['id,provider\ntrc_2,rampart\n'], { type: 'text/csv' }),
    )

    renderWithQuery(<ModelTracesSection me={OWNER_ME} active />)

    await waitFor(() => {
      expect(screen.getByText('rampart/rampart-onnx-v1')).toBeTruthy()
    })
    expect(screen.getByText('Heuristic fallback')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }))
    await waitFor(() => {
      expect(mocks.apiFetchBlob).toHaveBeenCalledWith(
        '/api/organisations/model-traces?format=csv',
      )
    })
  })

  it('handles 404 gracefully when the backend endpoint is not deployed', async () => {
    mocks.apiFetchValidated.mockRejectedValue(
      new ApiError('storage_unavailable', 'Not found', 404, 'req_1'),
    )

    renderWithQuery(<ModelTracesSection me={OWNER_ME} active />)

    await waitFor(() => {
      expect(
        screen.getByText('Model trace ledger is not available yet'),
      ).toBeTruthy()
    })
  })

  it('hides model traces from plain members and falls back to account section', () => {
    const { container } = renderWithQuery(
      <ModelTracesSection me={MEMBER_ME} active />,
    )
    expect(container.innerHTML).toBe('')

    const tracesSection = SETTINGS_SECTIONS.find(
      (section) => section.id === 'model-traces',
    )
    expect(tracesSection?.available(OWNER_ME)).toBe(true)
    expect(tracesSection?.available(MEMBER_ME)).toBe(false)
    expect(settingsSectionFrom('model-traces', MEMBER_ME)).toBe('account')
  })
})
