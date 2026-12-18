import { useState } from 'react'
import {
  modelCallTraceSchema,
  type ModelCallTrace,
  type ModelTraceDataClass,
  type ModelTraceOutcome,
  type ModelTraceRouteOwner,
  type ModuleId,
} from '@obiter/contracts'
import { Badge, Button, EmptyState, cn, type BadgeTone } from '@obiter/ui'
import { DownloadSimple, ShieldCheck } from '@obiter/ui/icons'
import { z } from 'zod'
import { ApiError, apiFetch, isApiNotFound } from '../api'
import { formatDateTime } from '../format'
import { ErrorNotice } from './settings-fields'

export const ROUTE_OWNER_META = {
  managed_eu: { label: 'Managed EU', tone: 'brand' },
  org_byok: { label: 'Org BYOK', tone: 'info' },
  user_byok: { label: 'User BYOK', tone: 'neutral' },
  local_ollama: { label: 'Local Ollama', tone: 'success' },
} satisfies Record<ModelTraceRouteOwner, { label: string; tone: BadgeTone }>

export const TRACE_OUTCOME_META = {
  ok: { label: 'OK', tone: 'success' },
  refused: { label: 'Refused', tone: 'warning' },
  error: { label: 'Error', tone: 'danger' },
  timeout: { label: 'Timeout', tone: 'warning' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
} satisfies Record<ModelTraceOutcome, { label: string; tone: BadgeTone }>

const DATA_CLASS_LABELS = {
  legislation: 'Legislation',
  licensed_case_law: 'Licensed case law',
  matter_private: 'Matter private',
  external_untrusted: 'External untrusted',
} satisfies Record<ModelTraceDataClass, string>

export const MODULE_LABELS = {
  matters: 'Matters',
  word_addin: 'Word add-in',
  inbox: 'Inbox',
  legislation: 'Legislation',
  case_law: 'Case law',
  authority_map: 'Authority map',
  verify: 'Verify',
  redact: 'Redact',
  agent: 'Agent',
  playbooks: 'Playbooks',
  tabular_review: 'Tabular review',
} satisfies Record<ModuleId, string>

const certificateSummarySchema = z.object({
  totalCalls: z.number().int().nonnegative(),
  pseudonymisedCount: z.number().int().nonnegative(),
  fallbackCount: z.number().int().nonnegative(),
  totalInputTokens: z.number().int().nonnegative(),
  totalOutputTokens: z.number().int().nonnegative(),
  totalCachedTokens: z.number().int().nonnegative(),
  totalCostMicros: z.number().int().nonnegative(),
  verificationPassedCount: z.number().int().nonnegative(),
  verificationFailedCount: z.number().int().nonnegative(),
})

const aiProvenanceCertificateSchema = z
  .object({
    version: z.literal('ai-provenance-certificate-v1'),
    organisationId: z.string().min(1),
    matterId: z.string().min(1),
    matterName: z.string().nullable().optional(),
    generatedByUserId: z.string().min(1),
    generatedAt: z.string().datetime({ offset: true }),
    summary: certificateSummarySchema.passthrough(),
    traces: z.array(modelCallTraceSchema),
    signature: z.null().optional(),
    signatureAlgorithm: z.literal('ed25519').nullable().optional(),
    signatureBase64: z.string().nullable().optional(),
    keyId: z.string().nullable().optional(),
  })
  .passthrough()

type CertificateOutcome =
  | { state: 'idle' }
  | { state: 'signed'; keyId: string; traceCount: number }
  | { state: 'unsigned'; traceCount: number }
  | { state: 'error'; message: string }

function truncateSha256(hash: string): string {
  return hash.slice(0, 8)
}

function formatCostMicros(costMicros: number): string {
  if (costMicros === 0) return '$0.00'
  const dollars = costMicros / 1_000_000
  if (dollars < 0.01) return `$${dollars.toFixed(4)}`
  return `$${dollars.toFixed(2)}`
}

function formatCacheHitPercent(
  inputTokens: number,
  cachedTokens: number,
): string | null {
  if (cachedTokens <= 0 || inputTokens <= 0) return null
  const ratio = Math.min(100, Math.round((cachedTokens / inputTokens) * 100))
  return `${ratio}% cached`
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

export interface ModelTraceInspectorProps {
  traces: readonly ModelCallTrace[]
  matterId?: string
  emptyTitle?: string
  emptyBody?: string
  compact?: boolean
  className?: string
}

export function ModelTraceInspector({
  traces,
  matterId,
  emptyTitle = 'No model calls recorded yet',
  emptyBody = 'AI model calls across Agent, Redact and Verify will appear here with content-free cryptographic hashes and egress metadata.',
  compact = false,
  className,
}: ModelTraceInspectorProps) {
  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {matterId ? <ExportCertificateBar matterId={matterId} /> : null}

      {traces.length === 0 ? (
        <EmptyState title={emptyTitle} body={emptyBody} />
      ) : (
        <ol className="divide-y divide-hairline rounded-xl border border-line bg-surface">
          {traces.map((trace) => (
            <ModelTraceRow key={trace.id} trace={trace} compact={compact} />
          ))}
        </ol>
      )}
    </div>
  )
}

function ModelTraceRow({
  trace,
  compact,
}: {
  trace: ModelCallTrace
  compact: boolean
}) {
  const routeMeta = ROUTE_OWNER_META[trace.routeOwner]
  const outcomeMeta = TRACE_OUTCOME_META[trace.outcome]
  const moduleLabel = MODULE_LABELS[trace.moduleId]
  const cacheHitLabel = formatCacheHitPercent(
    trace.inputTokens,
    trace.cachedTokens,
  )

  return (
    <li
      className={cn(
        'flex flex-col gap-2',
        compact ? 'px-3.5 py-3' : 'px-4 py-3.5',
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Badge tone="neutral">{moduleLabel}</Badge>
          <span className="text-body font-medium text-ink">
            {trace.operation.replaceAll('_', ' ')}
          </span>
          <Badge tone={routeMeta.tone}>{routeMeta.label}</Badge>
          <Badge tone={outcomeMeta.tone}>{outcomeMeta.label}</Badge>
          {trace.pseudonymised ? (
            <Badge tone="success">Pseudonymised</Badge>
          ) : null}
          {trace.fallbackUsed ? (
            <Badge tone="warning">Heuristic fallback</Badge>
          ) : null}
          {trace.verificationPassed === true ? (
            <Badge tone="success">Verified</Badge>
          ) : trace.verificationPassed === false ? (
            <Badge tone="danger">Verification failed</Badge>
          ) : null}
        </div>
        <time
          dateTime={trace.createdAt}
          className="shrink-0 tabular-nums text-caption text-subtle"
        >
          {formatDateTime(trace.createdAt)}
        </time>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-muted">
        <span className="font-mono text-ink">
          {trace.provider}/{trace.model}
        </span>
        <span aria-hidden>·</span>
        <span>
          {DATA_CLASS_LABELS[trace.inputDataClass]} →{' '}
          {DATA_CLASS_LABELS[trace.outputDataClass]}
        </span>
        <span aria-hidden>·</span>
        <span className="tabular-nums">
          {trace.inputTokens.toLocaleString()} in /{' '}
          {trace.outputTokens.toLocaleString()} out
          {cacheHitLabel ? ` (${cacheHitLabel})` : ''}
        </span>
        <span aria-hidden>·</span>
        <span className="tabular-nums">{trace.latencyMs} ms</span>
        <span aria-hidden>·</span>
        <span className="tabular-nums">
          {formatCostMicros(trace.costMicros)}
        </span>
        {trace.refusalCode ? (
          <>
            <span aria-hidden>·</span>
            <span className="text-warning">Refusal: {trace.refusalCode}</span>
          </>
        ) : null}
        {trace.errorCode ? (
          <>
            <span aria-hidden>·</span>
            <span className="text-danger">Error: {trace.errorCode}</span>
          </>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-caption text-muted">
        <span className="text-subtle">Hashes</span>
        <code
          title={`Prompt SHA-256: ${trace.promptSha256}`}
          className="rounded bg-fill px-1.5 py-0.5 font-mono text-caption text-ink"
        >
          {truncateSha256(trace.promptSha256)}
        </code>
        <span aria-hidden className="text-subtle">
          →
        </span>
        {trace.outputSha256 ? (
          <code
            title={`Output SHA-256: ${trace.outputSha256}`}
            className="rounded bg-fill px-1.5 py-0.5 font-mono text-caption text-ink"
          >
            {truncateSha256(trace.outputSha256)}
          </code>
        ) : (
          <span className="text-subtle">none</span>
        )}
        {trace.evidenceIds.length > 0 ? (
          <span className="ml-1 text-subtle">
            {trace.evidenceIds.length}{' '}
            {trace.evidenceIds.length === 1 ? 'authority' : 'authorities'}
          </span>
        ) : null}
        {trace.pseudonymMapId ? (
          <>
            <span aria-hidden className="text-subtle">
              ·
            </span>
            <span className="text-subtle">Token map</span>
            <code
              title={`Pseudonym token map ID: ${trace.pseudonymMapId}`}
              className="rounded bg-fill px-1.5 py-0.5 font-mono text-caption text-ink"
            >
              {trace.pseudonymMapId}
            </code>
          </>
        ) : null}
      </div>
    </li>
  )
}

export function ExportCertificateBar({ matterId }: { matterId: string }) {
  const [loading, setLoading] = useState(false)
  const [outcome, setOutcome] = useState<CertificateOutcome>({ state: 'idle' })

  async function handleExport() {
    setLoading(true)
    setOutcome({ state: 'idle' })
    try {
      const payload = await apiFetch<unknown>(
        `/api/matters/${matterId}/ai-provenance-certificate`,
      )
      const parsed = aiProvenanceCertificateSchema.safeParse(payload)
      if (!parsed.success) {
        setOutcome({
          state: 'error',
          message:
            'The server returned an unexpected AI provenance certificate format.',
        })
        return
      }
      const cert = parsed.data
      downloadJsonFile(
        cert,
        `matter-${matterId}-ai-provenance-certificate.json`,
      )
      if (
        cert.signatureAlgorithm === 'ed25519' &&
        cert.signatureBase64 &&
        cert.keyId
      ) {
        setOutcome({
          state: 'signed',
          keyId: cert.keyId,
          traceCount: cert.traces.length,
        })
      } else {
        setOutcome({
          state: 'unsigned',
          traceCount: cert.traces.length,
        })
      }
    } catch (cause) {
      if (isApiNotFound(cause)) {
        setOutcome({
          state: 'error',
          message:
            'AI provenance certificate export is not available on this server yet.',
        })
      } else {
        setOutcome({
          state: 'error',
          message:
            cause instanceof ApiError
              ? cause.message
              : 'Could not export the AI provenance certificate.',
        })
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <ShieldCheck size={16} aria-hidden className="shrink-0 text-brand" />
          <div className="min-w-0">
            <p className="text-body font-medium text-ink">
              AI provenance &amp; verification certificate
            </p>
            <p className="text-caption text-muted">
              One-click summary of every model call, data class,
              pseudonymisation status and verification result for this matter.
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          loading={loading}
          onClick={() => void handleExport()}
        >
          <DownloadSimple size={14} aria-hidden />
          Export certificate
        </Button>
      </div>

      {outcome.state === 'signed' ? (
        <p role="status" className="text-caption text-muted">
          Exported Ed25519-signed certificate covering {outcome.traceCount}{' '}
          {outcome.traceCount === 1 ? 'model call' : 'model calls'} (key{' '}
          <code className="font-mono text-ink">{outcome.keyId}</code>).
        </p>
      ) : outcome.state === 'unsigned' ? (
        <p role="status" className="text-caption text-muted">
          Exported unsigned certificate covering {outcome.traceCount}{' '}
          {outcome.traceCount === 1 ? 'model call' : 'model calls'} (signing key
          is not configured on this server).
        </p>
      ) : outcome.state === 'error' ? (
        <ErrorNotice message={outcome.message} />
      ) : null}
    </div>
  )
}
