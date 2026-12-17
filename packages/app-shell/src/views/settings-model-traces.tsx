import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  modelCallTraceListResponseSchema,
  modelTraceOutcomeSchema,
  modelTraceRouteOwnerSchema,
  moduleIdSchema,
  type MeResponse,
  type ModelCallTrace,
  type ModelTraceOutcome,
  type ModelTraceRouteOwner,
  type ModuleId,
} from '@obiter/contracts'
import { Button, EmptyState, Input, Select, Skeleton } from '@obiter/ui'
import { DownloadSimple } from '@obiter/ui/icons'
import {
  ApiError,
  apiFetchBlob,
  apiFetchValidated,
  isApiNotFound,
} from '../api'
import {
  MODULE_LABELS,
  ModelTraceInspector,
  ROUTE_OWNER_META,
  TRACE_OUTCOME_META,
} from './model-trace-inspector'
import { ErrorNotice, SectionHeading } from './settings-fields'

const MODULE_OPTIONS = [
  { value: 'all', label: 'All modules' },
  ...moduleIdSchema.options.map((moduleId) => ({
    value: moduleId,
    label: MODULE_LABELS[moduleId],
  })),
]

const ROUTE_OWNER_OPTIONS = [
  { value: 'all', label: 'All routes' },
  ...modelTraceRouteOwnerSchema.options.map((routeOwner) => ({
    value: routeOwner,
    label: ROUTE_OWNER_META[routeOwner].label,
  })),
]

const OUTCOME_OPTIONS = [
  { value: 'all', label: 'All outcomes' },
  ...modelTraceOutcomeSchema.options.map((outcome) => ({
    value: outcome,
    label: TRACE_OUTCOME_META[outcome].label,
  })),
]

export function buildModelTracesUrl(
  filters: {
    moduleId: 'all' | ModuleId
    routeOwner: 'all' | ModelTraceRouteOwner
    outcome: 'all' | ModelTraceOutcome
    provider: string
  },
  format?: 'csv',
): string {
  const params = new URLSearchParams()
  if (filters.moduleId !== 'all') params.set('moduleId', filters.moduleId)
  if (filters.routeOwner !== 'all') params.set('routeOwner', filters.routeOwner)
  if (filters.outcome !== 'all') params.set('outcome', filters.outcome)
  const provider = filters.provider.trim()
  if (provider) params.set('provider', provider)
  if (format) params.set('format', format)
  const search = params.toString()
  return search
    ? `/api/organisations/model-traces?${search}`
    : '/api/organisations/model-traces'
}

function matchesTraceFilter(
  trace: ModelCallTrace,
  moduleId: 'all' | ModuleId,
  routeOwner: 'all' | ModelTraceRouteOwner,
  outcome: 'all' | ModelTraceOutcome,
  query: string,
): boolean {
  if (moduleId !== 'all' && trace.moduleId !== moduleId) return false
  if (routeOwner !== 'all' && trace.routeOwner !== routeOwner) return false
  if (outcome !== 'all' && trace.outcome !== outcome) return false
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return (
    trace.provider.toLowerCase().includes(needle) ||
    trace.model.toLowerCase().includes(needle) ||
    trace.operation.toLowerCase().includes(needle)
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

export function ModelTracesSection({
  me,
  active,
}: {
  me: MeResponse
  active: boolean
}) {
  const organisation = me.organisation
  const role = me.user.role
  if (!organisation || (role !== 'owner' && role !== 'admin')) return null
  return <ModelTracesPanel organisationId={organisation.id} active={active} />
}

function ModelTracesPanel({
  organisationId,
  active,
}: {
  organisationId: string
  active: boolean
}) {
  const [moduleFilter, setModuleFilter] = useState<'all' | ModuleId>('all')
  const [routeFilter, setRouteFilter] = useState<'all' | ModelTraceRouteOwner>(
    'all',
  )
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | ModelTraceOutcome>(
    'all',
  )
  const [searchQuery, setSearchQuery] = useState('')
  const [downloadingCsv, setDownloadingCsv] = useState(false)
  const [csvError, setCsvError] = useState<string | null>(null)

  const trimmedQuery = searchQuery.trim()
  const filterState = {
    moduleId: moduleFilter,
    routeOwner: routeFilter,
    outcome: outcomeFilter,
    provider: trimmedQuery,
  }

  const tracesQuery = useQuery({
    queryKey: ['organisation-model-traces', organisationId, filterState],
    queryFn: () =>
      apiFetchValidated(
        buildModelTracesUrl(filterState),
        modelCallTraceListResponseSchema,
      ),
    enabled: active,
    retry: (count, error) => !isApiNotFound(error) && count < 1,
  })

  async function handleDownloadCsv() {
    setDownloadingCsv(true)
    setCsvError(null)
    try {
      const blob = await apiFetchBlob(buildModelTracesUrl(filterState, 'csv'))
      triggerBlobDownload(blob, 'organisation-model-traces.csv')
    } catch (cause) {
      if (isApiNotFound(cause)) {
        setCsvError(
          'CSV model trace export is not available on this server yet.',
        )
      } else {
        setCsvError(
          cause instanceof ApiError
            ? cause.message
            : 'Could not download the model traces CSV.',
        )
      }
    } finally {
      setDownloadingCsv(false)
    }
  }

  const hasFilters =
    moduleFilter !== 'all' ||
    routeFilter !== 'all' ||
    outcomeFilter !== 'all' ||
    trimmedQuery.length > 0

  const filteredTraces = (tracesQuery.data?.traces ?? []).filter((trace) =>
    matchesTraceFilter(
      trace,
      moduleFilter,
      routeFilter,
      outcomeFilter,
      trimmedQuery,
    ),
  )

  return (
    <section
      hidden={!active}
      aria-label="Model traces"
      className="flex flex-col gap-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <SectionHeading
          id="settings-model-traces-heading"
          level="h3"
          title="Model call traces"
          description="Content-free ledger of every AI model call across Agent, Redact and Verify with cryptographic prompt hashes, data classes, cache hits and egress routing."
        />
        <Button
          type="button"
          variant="secondary"
          size="sm"
          loading={downloadingCsv}
          disabled={tracesQuery.isError && isApiNotFound(tracesQuery.error)}
          onClick={() => void handleDownloadCsv()}
        >
          <DownloadSimple size={14} aria-hidden />
          Download CSV
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-44">
          <Select
            label="Module"
            ariaLabel="Filter by module"
            options={MODULE_OPTIONS}
            value={moduleFilter}
            onValueChange={(next) => {
              if (next === null || next === 'all') {
                setModuleFilter('all')
                return
              }
              const parsed = moduleIdSchema.safeParse(next)
              if (parsed.success) setModuleFilter(parsed.data)
            }}
          />
        </div>
        <div className="w-44">
          <Select
            label="Route"
            ariaLabel="Filter by route"
            options={ROUTE_OWNER_OPTIONS}
            value={routeFilter}
            onValueChange={(next) => {
              if (next === null || next === 'all') {
                setRouteFilter('all')
                return
              }
              const parsed = modelTraceRouteOwnerSchema.safeParse(next)
              if (parsed.success) setRouteFilter(parsed.data)
            }}
          />
        </div>
        <div className="w-40">
          <Select
            label="Outcome"
            ariaLabel="Filter by outcome"
            options={OUTCOME_OPTIONS}
            value={outcomeFilter}
            onValueChange={(next) => {
              if (next === null || next === 'all') {
                setOutcomeFilter('all')
                return
              }
              const parsed = modelTraceOutcomeSchema.safeParse(next)
              if (parsed.success) setOutcomeFilter(parsed.data)
            }}
          />
        </div>
        <div className="min-w-[14rem] flex-1">
          <Input
            label="Provider or model"
            type="search"
            placeholder="Filter by provider, model or operation…"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
        </div>
      </div>

      {csvError ? <ErrorNotice message={csvError} /> : null}

      {tracesQuery.isPending ? (
        <Skeleton className="h-40" />
      ) : tracesQuery.isError && isApiNotFound(tracesQuery.error) ? (
        <EmptyState
          title="Model trace ledger is not available yet"
          body="Organisation model call tracing is not enabled on this server yet. Traces will appear here once the update is deployed."
        />
      ) : tracesQuery.isError ? (
        <ErrorNotice
          message={
            tracesQuery.error instanceof ApiError
              ? tracesQuery.error.message
              : 'Could not load organisation model traces.'
          }
        />
      ) : (
        <ModelTraceInspector
          traces={filteredTraces}
          emptyTitle={
            hasFilters
              ? 'No model traces match your filters'
              : 'No model traces recorded yet'
          }
          emptyBody={
            hasFilters
              ? 'Try clearing or widening your module, route, outcome or provider filters.'
              : 'Model calls across Agent, Redact and Verify will appear here automatically.'
          }
        />
      )}
    </section>
  )
}
