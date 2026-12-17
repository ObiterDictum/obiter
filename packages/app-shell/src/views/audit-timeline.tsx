import { useState } from 'react'
import {
  auditExportManifestEntrySchema,
  auditExportManifestSchema,
  type AuditDiffValue,
  type AuditEntityType,
  type AuditEvent,
  type AuditSurface,
} from '@obiter/contracts'
import { Badge, Button, EmptyState, cn, type BadgeTone } from '@obiter/ui'
import { DownloadSimple, ShieldCheck } from '@obiter/ui/icons'
import { z } from 'zod'
import { ApiError, apiFetch, isApiNotFound } from '../api'
import { formatDateTime } from '../format'
import { ErrorNotice } from './settings-fields'

export const AUDIT_SURFACE_META = {
  web: { label: 'Web', tone: 'neutral' },
  desktop: { label: 'Desktop', tone: 'info' },
  word_addin: { label: 'Word add-in', tone: 'brand' },
  agent: { label: 'Agent', tone: 'info' },
  inbox: { label: 'Inbox', tone: 'neutral' },
  api: { label: 'API', tone: 'warning' },
  staff: { label: 'Staff', tone: 'warning' },
} satisfies Record<AuditSurface, { label: string; tone: BadgeTone }>

const ENTITY_TYPE_LABELS = {
  organisation: 'Organisation',
  organisation_module: 'Organisation module',
  member: 'Member',
  invite: 'Invitation',
  matter: 'Matter',
  document: 'Document',
  document_version: 'Document version',
  comment: 'Comment',
  redaction_run: 'Redaction run',
  verification_run: 'Verification run',
  agent_session: 'Agent session',
  agent_connection: 'Agent connection',
  email_message: 'Email message',
  auth: 'Authentication',
  billing: 'Billing',
} satisfies Record<AuditEntityType, string>

const unsignedAuditExportManifestSchema = z
  .object({
    version: z.literal('audit-export-v1'),
    organisationId: z.string().min(1),
    matterId: z.string().min(1).nullable(),
    exportedByUserId: z.string().min(1),
    exportedAt: z.string().datetime({ offset: true }),
    entries: z.array(auditExportManifestEntrySchema),
    signatureAlgorithm: z.literal('ed25519').nullable().optional(),
    signatureBase64: z.string().nullable().optional(),
    keyId: z.string().nullable().optional(),
  })
  .strict()

type ManifestOutcome =
  | { state: 'idle' }
  | { state: 'signed'; keyId: string; entryCount: number }
  | { state: 'unsigned'; entryCount: number }
  | { state: 'error'; message: string }

function truncateSha256(hash: string): string {
  return hash.slice(0, 8)
}

function isRedactedToken(value: string): boolean {
  const normalised = value.trim().toLowerCase()
  return (
    normalised === 'redacted' ||
    normalised === '[redacted]' ||
    normalised.startsWith('redacted:')
  )
}

function isRedactedEvent(event: AuditEvent): boolean {
  if (isRedactedToken(event.entityId)) return true
  const summary = event.diffSummary
  if (!summary) return false
  if (summary.redacted === true) return true
  for (const key of ['title', 'matterName', 'filename', 'entityTitle']) {
    const val = summary[key]
    if (typeof val === 'string' && isRedactedToken(val)) return true
  }
  return false
}

function formatActionLabel(action: string): string {
  const parts = action.split('.').filter(Boolean)
  if (parts.length === 0) return action
  const joined = parts
    .map((segment) => segment.replaceAll('_', ' '))
    .join(' · ')
  return joined.charAt(0).toUpperCase() + joined.slice(1)
}

function formatDiffKey(key: string): string {
  const spaced = key
    .replaceAll('_', ' ')
    .replace(/([a-z0-9])([A-Z])/gu, '$1 $2')
    .toLowerCase()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

function formatDiffValue(value: AuditDiffValue): string {
  if (value === null) return 'None'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'number') return String(value)
  if (isRedactedToken(value)) return 'Redacted'
  return value
}

function downloadJsonFile(payload: unknown, filename: string) {
  const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export interface AuditTimelineProps {
  events: readonly AuditEvent[]
  matterId?: string
  emptyTitle?: string
  emptyBody?: string
  showActor?: boolean
  compact?: boolean
  className?: string
}

export function AuditTimeline({
  events,
  matterId,
  emptyTitle = 'No activity recorded yet',
  emptyBody = 'Auditable actions will appear here in chronological order.',
  showActor = true,
  compact = false,
  className,
}: AuditTimelineProps) {
  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {matterId ? <ExportManifestBar matterId={matterId} /> : null}
      {events.length === 0 ? (
        <EmptyState title={emptyTitle} body={emptyBody} />
      ) : (
        <ol
          aria-label="Audit timeline"
          className="flex flex-col divide-y divide-line rounded-md border border-line bg-surface"
        >
          {events.map((event) => (
            <AuditEventRow
              key={event.id}
              event={event}
              showActor={showActor}
              compact={compact}
            />
          ))}
        </ol>
      )}
    </div>
  )
}

export function ExportManifestBar({ matterId }: { matterId: string }) {
  const [downloading, setDownloading] = useState(false)
  const [outcome, setOutcome] = useState<ManifestOutcome>({ state: 'idle' })

  async function handleExport() {
    setDownloading(true)
    setOutcome({ state: 'idle' })
    try {
      const raw = await apiFetch<unknown>(
        `/api/matters/${matterId}/export-manifest`,
      )
      const signed = auditExportManifestSchema.safeParse(raw)
      if (signed.success) {
        const manifest = signed.data
        const filename = `matter-${matterId}-export-manifest.json`
        downloadJsonFile(manifest, filename)
        if (
          manifest.signatureBase64.toLowerCase() === 'unsigned' ||
          manifest.keyId.toLowerCase() === 'unsigned'
        ) {
          setOutcome({
            state: 'unsigned',
            entryCount: manifest.entries.length,
          })
        } else {
          setOutcome({
            state: 'signed',
            keyId: manifest.keyId,
            entryCount: manifest.entries.length,
          })
        }
        return
      }

      const unsigned = unsignedAuditExportManifestSchema.safeParse(raw)
      if (unsigned.success) {
        const manifest = unsigned.data
        const filename = `matter-${matterId}-export-manifest.json`
        downloadJsonFile(manifest, filename)
        setOutcome({
          state: 'unsigned',
          entryCount: manifest.entries.length,
        })
        return
      }

      setOutcome({
        state: 'error',
        message:
          'The export manifest returned by the server did not match the expected schema.',
      })
    } catch (cause) {
      if (isApiNotFound(cause)) {
        setOutcome({
          state: 'error',
          message:
            'Tamper-evident export manifests are not available on this server yet.',
        })
      } else {
        setOutcome({
          state: 'error',
          message:
            cause instanceof ApiError
              ? cause.message
              : 'Could not download the export manifest.',
        })
      }
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          loading={downloading}
          onClick={() => void handleExport()}
        >
          <DownloadSimple size={14} aria-hidden />
          Export tamper-evident manifest
        </Button>
        {outcome.state === 'signed' ? (
          <div role="status" className="flex items-center gap-2">
            <Badge tone="success">
              <ShieldCheck size={12} aria-hidden />
              Ed25519 signed · {outcome.keyId}
            </Badge>
            <span className="text-caption text-subtle">
              {outcome.entryCount}{' '}
              {outcome.entryCount === 1 ? 'entry' : 'entries'}
            </span>
          </div>
        ) : null}
        {outcome.state === 'unsigned' ? (
          <div role="status" className="flex items-center gap-2">
            <Badge tone="warning">
              Unsigned manifest (no Ed25519 signature)
            </Badge>
            <span className="text-caption text-subtle">
              {outcome.entryCount}{' '}
              {outcome.entryCount === 1 ? 'entry' : 'entries'}
            </span>
          </div>
        ) : null}
      </div>
      {outcome.state === 'error' ? (
        <ErrorNotice message={outcome.message} />
      ) : null}
    </div>
  )
}

function AuditEventRow({
  event,
  showActor,
  compact,
}: {
  event: AuditEvent
  showActor: boolean
  compact: boolean
}) {
  const surface = AUDIT_SURFACE_META[event.surface]
  const entityLabel = ENTITY_TYPE_LABELS[event.entityType]
  const redacted = isRedactedEvent(event)
  const hasHashes = event.beforeSha256 !== null || event.afterSha256 !== null
  const diffEntries = Object.entries(event.diffSummary ?? {}).filter(
    ([key, value]) => !(key === 'redacted' && value === true),
  )

  return (
    <li
      className={cn(
        'flex flex-col gap-1.5',
        compact ? 'px-3 py-2.5' : 'px-4 py-3',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-item text-ink">
            {formatActionLabel(event.action)}
          </span>
          <Badge tone={surface.tone}>{surface.label}</Badge>
          {redacted ? (
            <Badge tone="neutral">Private item (access removed)</Badge>
          ) : null}
        </div>
        <time
          dateTime={event.createdAt}
          className="text-caption whitespace-nowrap text-subtle"
        >
          {formatDateTime(event.createdAt)}
        </time>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-muted">
        {showActor ? (
          <span>{event.actorName ?? event.actorUserId ?? 'System'}</span>
        ) : null}
        <span>
          {entityLabel}
          {redacted ? null : (
            <>
              {' · '}
              <span className="font-mono text-subtle">{event.entityId}</span>
            </>
          )}
        </span>
        {hasHashes ? (
          <Sha256TransitionPill
            beforeSha256={event.beforeSha256}
            afterSha256={event.afterSha256}
          />
        ) : null}
      </div>

      {diffEntries.length > 0 ? (
        <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-1 rounded-sm bg-raised px-2.5 py-1.5 text-caption">
          {diffEntries.map(([key, value]) => (
            <div key={key} className="flex items-baseline gap-1.5">
              <dt className="text-subtle">{formatDiffKey(key)}:</dt>
              <dd className="text-ink">{formatDiffValue(value)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </li>
  )
}

function Sha256TransitionPill({
  beforeSha256,
  afterSha256,
}: {
  beforeSha256: string | null
  afterSha256: string | null
}) {
  const beforeShort = beforeSha256 ? truncateSha256(beforeSha256) : 'none'
  const afterShort = afterSha256 ? truncateSha256(afterSha256) : 'none'
  const fullTitle = `SHA-256: ${beforeSha256 ?? 'none'} → ${afterSha256 ?? 'none'}`
  return (
    <span
      title={fullTitle}
      aria-label={fullTitle}
      className="inline-flex items-center gap-1 rounded-sm bg-fill px-2 py-0.5 font-mono text-caption text-muted"
    >
      {beforeShort} → {afterShort}
    </span>
  )
}
