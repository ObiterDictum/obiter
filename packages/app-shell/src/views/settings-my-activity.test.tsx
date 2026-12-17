import '@obiter/test-dom'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../scripts/test/vitest-compat'
import { cleanup, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { AuditEvent, MeResponse } from '@obiter/contracts'
import { ApiError } from '../api'
import { SETTINGS_SECTIONS, settingsSectionFrom } from '../settings-sections'

const mocks = vi.hoisted(() => ({
  apiFetchValidated: vi.fn(),
}))

const apiModule = { ...(await import('../api')) }
mock.module('../api', () => ({
  ...apiModule,
  apiFetchValidated: mocks.apiFetchValidated,
}))

const { MyActivitySection } = await import('./settings-my-activity')

const MEMBER_ME: MeResponse = {
  user: {
    id: 'usr_2',
    email: 'member@ashcombe.example',
    name: 'Callum Whitfield',
    role: 'member',
  },
  organisation: { id: 'org_1', name: 'Ashcombe Chambers', plan: 'modular' },
}

const ORGLESS_ME: MeResponse = {
  user: {
    id: 'usr_9',
    email: 'solo@example.com',
    name: 'Solo User',
    role: null,
  },
  organisation: null,
}

const MY_EVENTS: AuditEvent[] = [
  {
    id: 'aud_10',
    organisationId: 'org_1',
    actorUserId: 'usr_2',
    actorName: 'Callum Whitfield',
    matterId: 'mat_1',
    entityType: 'document',
    entityId: 'doc_7',
    action: 'document.uploaded',
    surface: 'web',
    beforeSha256: null,
    afterSha256: 'c'.repeat(64),
    requestId: 'req_10',
    createdAt: '2026-06-01T11:00:00Z',
  },
  {
    id: 'aud_11',
    organisationId: 'org_1',
    actorUserId: 'usr_2',
    actorName: 'Callum Whitfield',
    matterId: null,
    entityType: 'matter',
    entityId: '[redacted]',
    action: 'matter.opened',
    surface: 'agent',
    beforeSha256: null,
    afterSha256: null,
    diffSummary: { redacted: true, matterName: '[redacted]' },
    requestId: 'req_11',
    createdAt: '2026-06-01T11:30:00Z',
  },
]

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
})

afterEach(() => {
  cleanup()
})

describe('MyActivitySection', () => {
  it('renders chronological personal activity and handles redacted private items', async () => {
    mocks.apiFetchValidated.mockResolvedValue({
      events: MY_EVENTS,
      nextCursor: null,
    })

    renderWithQuery(<MyActivitySection me={MEMBER_ME} active />)

    expect(await screen.findByText('Document · uploaded')).toBeTruthy()
    expect(screen.getByText('none → cccccccc')).toBeTruthy()
    expect(screen.getByText('Matter · opened')).toBeTruthy()
    expect(screen.getByText('Agent')).toBeTruthy()
    expect(screen.getByText('Private item (access removed)')).toBeTruthy()
    expect(screen.queryByText('[redacted]')).toBeNull()
    expect(mocks.apiFetchValidated).toHaveBeenCalledWith(
      '/api/me/activity',
      expect.anything(),
    )
  })

  it('shows a graceful unavailable state when /api/me/activity returns 404', async () => {
    mocks.apiFetchValidated.mockRejectedValue(
      new ApiError('storage_unavailable', 'Route not found.', 404, 'req_404'),
    )

    renderWithQuery(<MyActivitySection me={MEMBER_ME} active />)

    expect(
      await screen.findByText('Activity history is not available yet'),
    ).toBeTruthy()
  })

  it('is available to all signed-in users in SETTINGS_SECTIONS', () => {
    const section = SETTINGS_SECTIONS.find((item) => item.id === 'activity')
    expect(section?.available()).toBe(true)
    expect(settingsSectionFrom('activity', MEMBER_ME)).toBe('activity')
    expect(settingsSectionFrom('activity', ORGLESS_ME)).toBe('activity')
  })
})
