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
import type { AuditEvent, MeResponse } from '@obiter/contracts'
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

const { AuditLogSection, buildAuditEventsUrl } =
  await import('./settings-audit-log')

const OWNER_ME: MeResponse = {
  user: {
    id: 'usr_1',
    email: 'owner@ashcombe.example',
    name: 'Imogen Hartley',
    role: 'owner',
  },
  organisation: { id: 'org_1', name: 'Ashcombe Chambers', plan: 'modular' },
}

const MEMBER_ME: MeResponse = {
  user: {
    id: 'usr_2',
    email: 'member@ashcombe.example',
    name: 'Callum Whitfield',
    role: 'member',
  },
  organisation: { id: 'org_1', name: 'Ashcombe Chambers', plan: 'modular' },
}

const EVENTS: AuditEvent[] = [
  {
    id: 'aud_1',
    organisationId: 'org_1',
    actorUserId: 'usr_1',
    actorName: 'Imogen Hartley',
    matterId: 'mat_1',
    entityType: 'document_version',
    entityId: 'dv_10',
    action: 'document.version_saved',
    surface: 'word_addin',
    beforeSha256: 'a'.repeat(64),
    afterSha256: 'b'.repeat(64),
    diffSummary: { paragraphsModified: 2 },
    requestId: 'req_1',
    createdAt: '2026-06-01T09:30:00Z',
  },
  {
    id: 'aud_2',
    organisationId: 'org_1',
    actorUserId: 'usr_2',
    actorName: 'Callum Whitfield',
    matterId: null,
    entityType: 'organisation_module',
    entityId: 'mod_verify',
    action: 'module.enabled',
    surface: 'web',
    beforeSha256: null,
    afterSha256: null,
    requestId: 'req_2',
    createdAt: '2026-06-01T10:15:00Z',
  },
]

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
  createObjectURLSpy = vi.fn(() => 'blob:http://obiter.test/audit.csv')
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

describe('AuditLogSection', () => {
  it('renders organisation audit events and supports action search filtering', async () => {
    mocks.apiFetchValidated.mockResolvedValue({
      events: EVENTS,
      nextCursor: null,
    })

    renderWithQuery(<AuditLogSection me={OWNER_ME} active />)

    expect(await screen.findByText('Document · version saved')).toBeTruthy()
    expect(screen.getByText('Module · enabled')).toBeTruthy()

    const searchInput = screen.getByLabelText('Action or search')
    fireEvent.change(searchInput, { target: { value: 'module.enabled' } })

    await waitFor(() => {
      expect(mocks.apiFetchValidated).toHaveBeenCalledWith(
        '/api/organisations/audit-events?action=module.enabled',
        expect.anything(),
      )
    })
    expect(await screen.findByText('Module · enabled')).toBeTruthy()
    expect(screen.queryByText('Document · version saved')).toBeNull()
  })

  it('filters by surface when selecting a surface option', async () => {
    mocks.apiFetchValidated.mockResolvedValue({
      events: EVENTS,
      nextCursor: null,
    })

    renderWithQuery(<AuditLogSection me={OWNER_ME} active />)
    await screen.findByText('Document · version saved')

    fireEvent.click(screen.getByRole('combobox', { name: 'Surface' }))
    const option = await screen.findByRole('option', { name: 'Word add-in' })
    fireEvent.focus(option)
    fireEvent.click(option)

    await waitFor(() => {
      expect(mocks.apiFetchValidated).toHaveBeenCalledWith(
        '/api/organisations/audit-events?surface=word_addin',
        expect.anything(),
      )
    })
    expect(await screen.findByText('Document · version saved')).toBeTruthy()
    expect(screen.queryByText('Module · enabled')).toBeNull()
  })

  it('builds CSV export URLs with active surface and action filters', () => {
    expect(buildAuditEventsUrl('all', '')).toBe(
      '/api/organisations/audit-events',
    )
    expect(buildAuditEventsUrl('word_addin', 'version_saved', 'csv')).toBe(
      '/api/organisations/audit-events?surface=word_addin&action=version_saved&format=csv',
    )
  })

  it('downloads CSV with current filters when clicking Download CSV', async () => {
    mocks.apiFetchValidated.mockResolvedValue({
      events: EVENTS,
      nextCursor: null,
    })
    mocks.apiFetchBlob.mockResolvedValue(
      new Blob(['id,action\naud_1,document.version_saved\n'], {
        type: 'text/csv',
      }),
    )

    renderWithQuery(<AuditLogSection me={OWNER_ME} active />)
    await screen.findByText('Document · version saved')

    fireEvent.change(screen.getByLabelText('Action or search'), {
      target: { value: 'version' },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }))

    await waitFor(() => {
      expect(mocks.apiFetchBlob).toHaveBeenCalledWith(
        '/api/organisations/audit-events?action=version&format=csv',
      )
    })
    expect(createObjectURLSpy).toHaveBeenCalledTimes(1)
    expect(revokeObjectURLSpy).toHaveBeenCalledTimes(1)
  })

  it('shows a graceful unavailable state when the API returns 404', async () => {
    mocks.apiFetchValidated.mockRejectedValue(
      new ApiError('storage_unavailable', 'Route not found.', 404, 'req_404'),
    )

    renderWithQuery(<AuditLogSection me={OWNER_ME} active />)

    expect(
      await screen.findByText('Audit log is not available yet'),
    ).toBeTruthy()
  })

  it('does not render for plain members and gates the settings section to owners and admins', () => {
    const { container } = renderWithQuery(
      <AuditLogSection me={MEMBER_ME} active />,
    )
    expect(container.innerHTML).toBe('')

    const auditSection = SETTINGS_SECTIONS.find(
      (section) => section.id === 'audit-log',
    )
    expect(auditSection?.available(OWNER_ME)).toBe(true)
    expect(
      auditSection?.available({
        ...MEMBER_ME,
        user: { ...MEMBER_ME.user, role: 'admin' },
      }),
    ).toBe(true)
    expect(auditSection?.available(MEMBER_ME)).toBe(false)
    expect(settingsSectionFrom('audit-log', MEMBER_ME)).toBe('account')
  })
})
