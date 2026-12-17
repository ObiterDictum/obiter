import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Badge, Button, EmptyState, Input, Select, Skeleton } from '@obiter/ui'
import { z } from 'zod'
import { ApiError, apiFetch, apiFetchValidated, isApiNotFound } from '../api'
import { formatDateTime } from '../format'
import { ErrorNotice, SavedNotice, SectionHeading } from './settings-fields'

const lifecycleResponseSchema = z.object({
  status: z.enum(['active', 'pending_purge']),
  deletedAt: z.string().datetime({ offset: true }).nullable(),
  purgeAfter: z.string().datetime({ offset: true }).nullable(),
  reason: z.string().nullable(),
})

const breakGlassSessionSchema = z.object({
  id: z.string().min(1),
  entityType: z.enum(['matter', 'document']),
  entityId: z.string().min(1),
  reason: z.string().min(1),
  startedAt: z.string().datetime({ offset: true }),
  endedAt: z.string().datetime({ offset: true }).nullable(),
})

const breakGlassListResponseSchema = z.object({
  sessions: z.array(breakGlassSessionSchema),
})

const BREAK_GLASS_ENTITY_OPTIONS = [
  { value: 'matter', label: 'Matter' },
  { value: 'document', label: 'Document' },
]

export function OrganisationLifecycleAndBreakGlass({
  organisationId,
  active,
}: {
  organisationId: string
  active: boolean
}) {
  return (
    <>
      <OrganisationSoftDeletePanel
        organisationId={organisationId}
        active={active}
      />
      <BreakGlassAccessPanel organisationId={organisationId} active={active} />
    </>
  )
}

function OrganisationSoftDeletePanel({
  organisationId,
  active,
}: {
  organisationId: string
  active: boolean
}) {
  const queryClient = useQueryClient()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const lifecycleQuery = useQuery({
    queryKey: ['organisation-lifecycle', organisationId],
    queryFn: () =>
      apiFetchValidated(
        '/api/organisations/lifecycle',
        lifecycleResponseSchema,
      ),
    enabled: active,
    retry: (count, err) => !isApiNotFound(err) && count < 1,
  })

  const softDeleteMutation = useMutation({
    mutationFn: async () => {
      await apiFetch('/api/organisations/soft-delete', {
        method: 'POST',
        body: JSON.stringify({
          reason: reason.trim() || undefined,
        }),
      })
    },
    onMutate: () => {
      setError(null)
      setNotice(null)
    },
    onSuccess: async () => {
      setReason('')
      setNotice('Organisation scheduled for 30-day soft deletion.')
      await queryClient.invalidateQueries({
        queryKey: ['organisation-lifecycle', organisationId],
      })
    },
    onError: (cause) => {
      setError(
        cause instanceof ApiError
          ? cause.message
          : 'Could not schedule organisation deletion.',
      )
    },
  })

  const restoreMutation = useMutation({
    mutationFn: async () => {
      await apiFetch('/api/organisations/restore', {
        method: 'POST',
        body: JSON.stringify({}),
      })
    },
    onMutate: () => {
      setError(null)
      setNotice(null)
    },
    onSuccess: async () => {
      setNotice('Organisation restored to active status.')
      await queryClient.invalidateQueries({
        queryKey: ['organisation-lifecycle', organisationId],
      })
    },
    onError: (cause) => {
      setError(
        cause instanceof ApiError
          ? cause.message
          : 'Could not restore organisation.',
      )
    },
  })

  return (
    <div className="flex max-w-[540px] flex-col gap-4 border-t border-line pt-8">
      <SectionHeading
        id="settings-org-lifecycle-heading"
        level="h3"
        title="Organisation deletion & 30-day recovery"
        description="Soft-deleting an organisation requires two-factor authentication, immediately blocks member access, and retains data for 30 days so an owner can restore it."
      />

      {error ? <ErrorNotice message={error} /> : null}
      <SavedNotice message={notice ?? ''} show={notice !== null} />

      {lifecycleQuery.isPending ? (
        <Skeleton className="h-24" />
      ) : lifecycleQuery.isError && isApiNotFound(lifecycleQuery.error) ? (
        <EmptyState
          title="Organisation soft-delete is not available yet"
          body="30-day MFA-gated organisation deletion is not enabled on this server yet."
        />
      ) : lifecycleQuery.isError ? (
        <ErrorNotice
          message={
            lifecycleQuery.error instanceof ApiError
              ? lifecycleQuery.error.message
              : 'Could not load organisation lifecycle status.'
          }
        />
      ) : lifecycleQuery.data.status === 'pending_purge' ? (
        <div className="flex flex-col gap-3 rounded-xl border border-warning/40 bg-surface p-4">
          <div className="flex items-center gap-2">
            <Badge tone="warning">Pending purge</Badge>
            {lifecycleQuery.data.purgeAfter ? (
              <span className="text-caption text-muted">
                Scheduled purge {formatDateTime(lifecycleQuery.data.purgeAfter)}
              </span>
            ) : null}
          </div>
          {lifecycleQuery.data.reason ? (
            <p className="text-meta text-ink">
              Reason: {lifecycleQuery.data.reason}
            </p>
          ) : null}
          <div>
            <Button
              type="button"
              variant="secondary"
              loading={restoreMutation.isPending}
              onClick={() => restoreMutation.mutate()}
            >
              Restore organisation
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <Input
            label="Reason for deletion (optional)"
            type="text"
            placeholder="e.g. Firm merger or closing workspace"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <div>
            <Button
              type="button"
              variant="danger"
              loading={softDeleteMutation.isPending}
              onClick={() => softDeleteMutation.mutate()}
            >
              Schedule 30-day soft delete
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

function BreakGlassAccessPanel({
  organisationId,
  active,
}: {
  organisationId: string
  active: boolean
}) {
  const queryClient = useQueryClient()
  const [entityType, setEntityType] = useState<'matter' | 'document'>('matter')
  const [entityId, setEntityId] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [endingId, setEndingId] = useState<string | null>(null)

  const sessionsQuery = useQuery({
    queryKey: ['organisation-break-glass', organisationId],
    queryFn: () =>
      apiFetchValidated(
        '/api/organisations/break-glass',
        breakGlassListResponseSchema,
      ),
    enabled: active,
    retry: (count, err) => !isApiNotFound(err) && count < 1,
  })

  const startMutation = useMutation({
    mutationFn: async () => {
      await apiFetch('/api/organisations/break-glass/start', {
        method: 'POST',
        body: JSON.stringify({
          entityType,
          entityId: entityId.trim(),
          reason: reason.trim(),
        }),
      })
    },
    onMutate: () => {
      setError(null)
      setNotice(null)
    },
    onSuccess: async () => {
      setEntityId('')
      setReason('')
      setNotice('Read-only break-glass session started and logged to audit.')
      await queryClient.invalidateQueries({
        queryKey: ['organisation-break-glass', organisationId],
      })
    },
    onError: (cause) => {
      setError(
        cause instanceof ApiError
          ? cause.message
          : 'Could not start break-glass access session.',
      )
    },
  })

  const endMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      await apiFetch(`/api/organisations/break-glass/${sessionId}/end`, {
        method: 'POST',
        body: JSON.stringify({}),
      })
    },
    onMutate: (sessionId) => {
      setEndingId(sessionId)
      setError(null)
      setNotice(null)
    },
    onSuccess: async () => {
      setNotice('Break-glass session ended and logged to audit.')
      await queryClient.invalidateQueries({
        queryKey: ['organisation-break-glass', organisationId],
      })
    },
    onError: (cause) => {
      setError(
        cause instanceof ApiError
          ? cause.message
          : 'Could not end break-glass access session.',
      )
    },
    onSettled: () => {
      setEndingId(null)
    },
  })

  function handleStart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!entityId.trim()) {
      setError('Enter the matter or document ID to inspect.')
      return
    }
    if (reason.trim().length < 8) {
      setError('Provide an audit reason of at least 8 characters.')
      return
    }
    startMutation.mutate()
  }

  return (
    <div className="flex max-w-[600px] flex-col gap-4 border-t border-line pt-8">
      <SectionHeading
        id="settings-break-glass-heading"
        level="h3"
        title="Audited break-glass access"
        description="Owners can open an active private organisation item in read-only mode with a mandatory compliance reason. Both opening and ending access are written atomically to the audit ledger."
      />

      {error ? <ErrorNotice message={error} /> : null}
      <SavedNotice message={notice ?? ''} show={notice !== null} />

      {sessionsQuery.isPending ? (
        <Skeleton className="h-28" />
      ) : sessionsQuery.isError && isApiNotFound(sessionsQuery.error) ? (
        <EmptyState
          title="Break-glass access is not available yet"
          body="Audited owner break-glass access is not enabled on this server yet."
        />
      ) : sessionsQuery.isError ? (
        <ErrorNotice
          message={
            sessionsQuery.error instanceof ApiError
              ? sessionsQuery.error.message
              : 'Could not load break-glass access sessions.'
          }
        />
      ) : (
        <>
          <form
            className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4"
            onSubmit={handleStart}
            noValidate
          >
            <div className="flex flex-wrap gap-3">
              <div className="w-40">
                <Select
                  label="Item type"
                  ariaLabel="Break-glass item type"
                  options={BREAK_GLASS_ENTITY_OPTIONS}
                  value={entityType}
                  onValueChange={(next) => {
                    if (next === 'matter' || next === 'document') {
                      setEntityType(next)
                    }
                  }}
                />
              </div>
              <div className="min-w-[12rem] flex-1">
                <Input
                  label="Item ID"
                  type="text"
                  placeholder="e.g. mat_123 or doc_456"
                  value={entityId}
                  onChange={(event) => setEntityId(event.target.value)}
                />
              </div>
            </div>
            <Input
              label="Compliance reason"
              type="text"
              placeholder="e.g. Regulatory audit request ref #2026-44"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
            <div>
              <Button
                type="submit"
                variant="secondary"
                loading={startMutation.isPending}
              >
                Start read-only break-glass access
              </Button>
            </div>
          </form>

          {sessionsQuery.data.sessions.length > 0 ? (
            <ul className="divide-y divide-hairline rounded-xl border border-line bg-surface">
              {sessionsQuery.data.sessions.map((session) => {
                const isActive = session.endedAt === null
                return (
                  <li
                    key={session.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="flex min-w-0 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="neutral">{session.entityType}</Badge>
                        <code className="font-mono text-caption text-ink">
                          {session.entityId}
                        </code>
                        {isActive ? (
                          <Badge tone="warning">Active read-only</Badge>
                        ) : (
                          <Badge tone="neutral">Ended</Badge>
                        )}
                      </div>
                      <p className="text-caption text-muted">
                        {session.reason} · Started{' '}
                        {formatDateTime(session.startedAt)}
                        {session.endedAt
                          ? ` · Ended ${formatDateTime(session.endedAt)}`
                          : ''}
                      </p>
                    </div>
                    {isActive ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={endingId === session.id}
                        onClick={() => endMutation.mutate(session.id)}
                      >
                        End access
                      </Button>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          ) : null}
        </>
      )}
    </div>
  )
}
