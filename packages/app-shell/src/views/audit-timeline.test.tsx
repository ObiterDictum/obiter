import '@obiter/test-dom'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../scripts/test/vitest-compat'
import { cleanup, render, screen } from '@testing-library/react'
import type { AuditEvent } from '@obiter/contracts'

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

const originalCreateObjectURL = URL.createObjectURL
const originalRevokeObjectURL = URL.revokeObjectURL
let createObjectURLSpy: ReturnType<typeof vi.fn>
let revokeObjectURLSpy: ReturnType<typeof vi.fn>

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
  it('renders redacted private items cleanly without leaking raw placeholder entity IDs', () => {
    render(<AuditTimeline events={[REDACTED_EVENT]} />)

    expect(screen.getByText('Private item (access removed)')).toBeTruthy()
    expect(screen.getByText('Desktop')).toBeTruthy()
    expect(screen.queryByText('[redacted]')).toBeNull()
    expect(screen.getByText('Redacted')).toBeTruthy()
  })
})
