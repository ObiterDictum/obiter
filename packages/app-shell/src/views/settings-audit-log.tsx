import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  auditEventListResponseSchema,
  auditSurfaceSchema,
  type AuditEvent,
  type AuditSurface,
  type MeResponse,
} from '@obiter/contracts'
import { Button, EmptyState, Input, Select, Skeleton } from '@obiter/ui'
import { DownloadSimple } from '@obiter/ui/icons'
import {
  ApiError,
  apiFetchBlob,
  apiFetchValidated,
  isApiNotFound,
} from '../api'
import { AUDIT_SURFACE_META, AuditTimeline } from './audit-timeline'
import { ErrorNotice, SectionHeading } from './settings-fields'

const SURFACE_OPTIONS = [
  { value: 'all', label: 'All surfaces' },
  ...auditSurfaceSchema.options.map((surface) => ({
    value: surface,
    label: AUDIT_SURFACE_META[surface].label,
  })),
]

export function buildAuditEventsUrl(
  surface: 'all' | AuditSurface,
  query: string,
  format?: 'csv',
): string {
  const params = new URLSearchParams()
  if (surface !== 'all') params.set('surface', surface)
  const trimmed = query.trim()
  if (trimmed) params.set('action', trimmed)
  if (format) params.set('format', format)
  const search = params.toString()
  return search
    ? `/api/organisations/audit-events?${search}`
    : '/api/organisations/audit-events'
}

function matchesFilter(
  event: AuditEvent,
  surface: 'all' | AuditSurface,
  query: string,
): boolean {
  if (surface !== 'all' && event.surface !== surface) return false
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return (
    event.action.toLowerCase().includes(needle) ||
    event.entityType.toLowerCase().includes(needle) ||
    event.entityId.toLowerCase().includes(needle) ||
    (event.actorName?.toLowerCase().includes(needle) ?? false)
  )
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export function AuditLogSection({
  me,
  active,
}: {
  me: MeResponse
  active: boolean
}) {
  const organisation = me.organisation
  const role = me.user.role
  if (!organisation || (role !== 'owner' && role !== 'admin')) return null
  return <AuditLogPanel organisationId={organisation.id} active={active} />
}

function AuditLogPanel({
  organisationId,
  active,
}: {
  organisationId: string
  active: boolean
}) {
  const [surfaceFilter, setSurfaceFilter] = useState<'all' | AuditSurface>(
    'all',
  )
  const [searchQuery, setSearchQuery] = useState('')
  const [downloadingCsv, setDownloadingCsv] = useState(false)
  const [csvError, setCsvError] = useState<string | null>(null)

  const trimmedQuery = searchQuery.trim()
  const eventsQuery = useQuery({
    queryKey: [
      'organisation-audit-events',
      organisationId,
      surfaceFilter,
      trimmedQuery,
    ],
    queryFn: () =>
      apiFetchValidated(
        buildAuditEventsUrl(surfaceFilter, trimmedQuery),
        auditEventListResponseSchema,
      ),
    enabled: active,
    retry: (count, error) => !isApiNotFound(error) && count < 1,
  })

  async function handleDownloadCsv() {
    setDownloadingCsv(true)
    setCsvError(null)
    try {
      const blob = await apiFetchBlob(
        buildAuditEventsUrl(surfaceFilter, trimmedQuery, 'csv'),
      )
      triggerBlobDownload(blob, 'organisation-audit-log.csv')
    } catch (cause) {
      if (isApiNotFound(cause)) {
        setCsvError('CSV audit export is not available on this server yet.')
      } else {
        setCsvError(
          cause instanceof ApiError
            ? cause.message
            : 'Could not download the audit log CSV.',
        )
      }
    } finally {
      setDownloadingCsv(false)
    }
  }

  const hasFilters = surfaceFilter !== 'all' || trimmedQuery.length > 0
  const filteredEvents = (eventsQuery.data?.events ?? []).filter((event) =>
    matchesFilter(event, surfaceFilter, trimmedQuery),
  )

  return (
    <section
      hidden={!active}
      aria-label="Audit log"
      className="flex flex-col gap-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <SectionHeading
          id="settings-audit-log-heading"
          level="h3"
          title="Organisation audit log"
          description="Chronological record of auditable actions across your organisation, including document versions, access changes, and agent activity."
        />
        <Button
          type="button"
          variant="secondary"
          size="sm"
          loading={downloadingCsv}
          disabled={eventsQuery.isError && isApiNotFound(eventsQuery.error)}
          onClick={() => void handleDownloadCsv()}
        >
          <DownloadSimple size={14} aria-hidden />
          Download CSV
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-48">
          <Select
            label="Surface"
            ariaLabel="Filter by surface"
            options={SURFACE_OPTIONS}
            value={surfaceFilter}
            onValueChange={(next) => {
              if (next === null || next === 'all') {
                setSurfaceFilter('all')
                return
              }
              const parsed = auditSurfaceSchema.safeParse(next)
              if (parsed.success) setSurfaceFilter(parsed.data)
            }}
          />
        </div>
        <div className="min-w-[14rem] flex-1">
          <Input
            label="Action or search"
            type="search"
            placeholder="Filter by action, actor or entity…"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
        </div>
      </div>

      {csvError ? <ErrorNotice message={csvError} /> : null}

      {eventsQuery.isPending ? (
        <Skeleton className="h-40" />
      ) : eventsQuery.isError && isApiNotFound(eventsQuery.error) ? (
        <EmptyState
          title="Audit log is not available yet"
          body="Organisation audit logging is not enabled on this server yet. Events will appear here once the update is deployed."
        />
      ) : eventsQuery.isError ? (
        <ErrorNotice
          message={
            eventsQuery.error instanceof ApiError
              ? eventsQuery.error.message
              : 'Could not load the organisation audit log.'
          }
        />
      ) : (
        <AuditTimeline
          events={filteredEvents}
          emptyTitle={
            hasFilters
              ? 'No audit events match your filters'
              : 'No audit events recorded yet'
          }
          emptyBody={
            hasFilters
              ? 'Try clearing or widening your surface or action filters.'
              : 'Auditable actions taken by members of your organisation will appear here.'
          }
        />
      )}
    </section>
  )
}
