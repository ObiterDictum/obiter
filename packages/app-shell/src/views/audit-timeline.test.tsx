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
import type { AuditEvent, AuditExportManifest } from '@obiter/contracts'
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

const { AuditTimeline } = await import('./audit-timeline')
const { MatterProvenanceSection } = await import('./matter-provenance')

const HASH_A = 'a'.repeat(64)
const HASH_B = 'b'.repeat(64)

const SAMPLE_EVENT: AuditEvent = {
  id: 'aud_1',
  organisationId: 'org_1',
  actorUserId: 'usr_1',
  actorName: 'Imogen Hartley',
  matterId: 'mat_1',
  entityType: 'document_version',
  entityId: 'dv_42',
  action: 'document.version_saved',
  surface: 'word_addin',
  beforeSha256: HASH_A,
  afterSha256: HASH_B,
  diffSummary: {
    paragraphsModified: 3,
    trackedChangesAccepted: 1,
  },
  requestId: 'req_1',
  createdAt: '2026-06-01T12:05:00Z',
}

const REDACTED_EVENT: AuditEvent = {
  id: 'aud_2',
  organisationId: 'org_1',
  actorUserId: 'usr_1',
  actorName: 'Imogen Hartley',
  matterId: null,
  entityType: 'matter',
  entityId: '[redacted]',
  action: 'matter.viewed',
  surface: 'desktop',
  beforeSha256: null,
  afterSha256: null,
  diffSummary: {
    redacted: true,
    title: '[redacted]',
  },
  requestId: 'req_2',
  createdAt: '2026-06-01T13:00:00Z',
}

const SIGNED_MANIFEST: AuditExportManifest = {
  version: 'audit-export-v1',
  organisationId: 'org_1',
  matterId: 'mat_1',
  exportedByUserId: 'usr_1',
  exportedAt: '2026-06-01T14:00:00Z',
  entries: [
    {
      path: 'documents/pleading-v2.docx',
      sha256: HASH_B,
      byteLength: 48210,
      softDeleted: false,
    },
  ],
  signatureAlgorithm: 'ed25519',
  signatureBase64: 'c2lnbmF0dXJl',
  keyId: 'k_2026_01',
}

const originalCreateObjectURL = URL.createObjectURL
const originalRevokeObjectURL = URL.revokeObjectURL
let createObjectURLSpy: ReturnType<typeof vi.fn>
let revokeObjectURLSpy: ReturnType<typeof vi.fn>

function renderWithQuery(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  createObjectURLSpy = vi.fn(() => 'blob:http://obiter.test/manifest')
  revokeObjectURLSpy = vi.fn()
  Object.assign(URL, {
    createObjectURL: createObjectURLSpy,
    revokeObjectURL: revokeObjectURLSpy,
  })
})

afterEach(() => {
  cleanup()
  Object.assign(URL, {
    createObjectURL: originalCreateObjectURL,
    revokeObjectURL: originalRevokeObjectURL,
  })
})

describe('AuditTimeline', () => {
  it('renders surface badge, action label, actor, entity, truncated SHA-256 pill and diff summary', () => {
    render(<AuditTimeline events={[SAMPLE_EVENT]} />)

    expect(screen.getByText('Document · version saved')).toBeTruthy()
    expect(screen.getByText('Word add-in')).toBeTruthy()
    expect(screen.getByText('Imogen Hartley')).toBeTruthy()
    expect(screen.getByText('dv_42')).toBeTruthy()
    expect(screen.getByText('aaaaaaaa → bbbbbbbb')).toBeTruthy()
    expect(screen.getByText('Paragraphs modified:')).toBeTruthy()
    expect(screen.getByText('3')).toBeTruthy()
    expect(screen.getByText('Tracked changes accepted:')).toBeTruthy()
    expect(screen.getByText('1')).toBeTruthy()
  })

  it('renders redacted private items cleanly without leaking raw placeholder entity IDs', () => {
    render(<AuditTimeline events={[REDACTED_EVENT]} />)

    expect(screen.getByText('Private item (access removed)')).toBeTruthy()
    expect(screen.getByText('Desktop')).toBeTruthy()
    expect(screen.queryByText('[redacted]')).toBeNull()
    expect(screen.getByText('Redacted')).toBeTruthy()
  })

  it('downloads and validates a signed Ed25519 export manifest', async () => {
    mocks.apiFetch.mockResolvedValue(SIGNED_MANIFEST)

    render(<AuditTimeline events={[SAMPLE_EVENT]} matterId="mat_1" />)

    fireEvent.click(
      screen.getByRole('button', { name: 'Export tamper-evident manifest' }),
    )

    await waitFor(() => {
      expect(mocks.apiFetch).toHaveBeenCalledWith(
        '/api/matters/mat_1/export-manifest',
      )
    })
    expect(await screen.findByText('Ed25519 signed · k_2026_01')).toBeTruthy()
    expect(screen.getByText('1 entry')).toBeTruthy()
    expect(createObjectURLSpy).toHaveBeenCalledTimes(1)
    expect(revokeObjectURLSpy).toHaveBeenCalledTimes(1)
  })

  it('downloads an unsigned manifest and surfaces the unsigned warning clearly', async () => {
    mocks.apiFetch.mockResolvedValue({
      version: 'audit-export-v1',
      organisationId: 'org_1',
      matterId: 'mat_1',
      exportedByUserId: 'usr_1',
      exportedAt: '2026-06-01T14:00:00Z',
      entries: SIGNED_MANIFEST.entries,
      signatureAlgorithm: null,
      signatureBase64: null,
      keyId: null,
    })

    render(<AuditTimeline events={[SAMPLE_EVENT]} matterId="mat_1" />)

    fireEvent.click(
      screen.getByRole('button', { name: 'Export tamper-evident manifest' }),
    )

    expect(
      await screen.findByText('Unsigned manifest (no Ed25519 signature)'),
    ).toBeTruthy()
    expect(createObjectURLSpy).toHaveBeenCalledTimes(1)
  })

  it('shows a clear unavailable message when the export manifest endpoint returns 404', async () => {
    mocks.apiFetch.mockRejectedValue(
      new ApiError('storage_unavailable', 'Not found.', 404, 'req_404'),
    )

    render(<AuditTimeline events={[SAMPLE_EVENT]} matterId="mat_1" />)

    fireEvent.click(
      screen.getByRole('button', { name: 'Export tamper-evident manifest' }),
    )

    expect(
      await screen.findByText(
        'Tamper-evident export manifests are not available on this server yet.',
      ),
    ).toBeTruthy()
  })
})

describe('MatterProvenanceSection', () => {
  it('loads matter audit events and displays the provenance timeline with export manifest', async () => {
    mocks.apiFetchValidated.mockResolvedValue({
      events: [SAMPLE_EVENT],
      nextCursor: null,
    })

    renderWithQuery(<MatterProvenanceSection matterId="mat_1" />)

    expect(await screen.findByText('Document · version saved')).toBeTruthy()
    expect(screen.getByText('1 event')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Export tamper-evident manifest' }),
    ).toBeTruthy()
    expect(mocks.apiFetchValidated).toHaveBeenCalledWith(
      '/api/matters/mat_1/audit-events',
      expect.anything(),
    )
  })

  it('shows an honest unavailable state when the matter audit endpoint returns 404', async () => {
    mocks.apiFetchValidated.mockRejectedValue(
      new ApiError('storage_unavailable', 'Route not found.', 404, 'req_404'),
    )

    renderWithQuery(<MatterProvenanceSection matterId="mat_1" />)

    expect(
      await screen.findByText('Provenance timeline is not available yet'),
    ).toBeTruthy()
  })
})
