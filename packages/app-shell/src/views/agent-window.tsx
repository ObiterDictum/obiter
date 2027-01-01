import { PagePanelToggle } from '../page-panel'
import { AgentPresence } from '@obiter/ui/agent-presence'
import { useEffect, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from '@tanstack/react-router'
import { ApiError } from '../api'
import { sessionQueryOptions } from '../agent-sessions'
import { isRunStreamConnected } from '../agent-presence'
import { usePersonalStore } from '../personal-store/device-store'
import {
  deviceSessionQueryOptions,
  recordSessionTurns,
} from '../personal-store/session-turns'
import { ShellNotFound } from '../shell-states'
import { MatterTextNote } from '../agent-panel-support'
import { AgentComposer } from './agent-composer'
import { AgentTurn } from './agent-turn'

export function AgentWindowView() {
  const params = useParams({ strict: false })
  const navigate = useNavigate()
  const sessionId =
    'sessionId' in params && typeof params.sessionId === 'string'
      ? params.sessionId
      : undefined
  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-surface px-4">
      {!sessionId ? (
        <div className="absolute pt-4">
          <PagePanelToggle />
        </div>
      ) : null}
      <div className="mx-auto flex min-h-full w-full max-w-[760px] flex-col py-6">
        {sessionId ? null : (
          <header className="mb-6 mt-auto flex flex-col items-center gap-3 text-center">
            <AgentPresence state="idle" size={14} />
            <h1 className="text-title text-ink">
              Ask Heilbron about the law of England and Wales
            </h1>
            <p className="text-meta text-muted">
              Only you can see this conversation. It searches case law and
              legislation; matter documents are never used.
            </p>
            <MatterTextNote documentAttached={false} lawOnly />
          </header>
        )}
        <AgentConversation
          key={sessionId ?? 'new'}
          sessionId={sessionId}
          matterId={null}
          onSent={(id) =>
            void navigate({
              to: '/agent/$sessionId',
              params: { sessionId: id },
            })
          }
        />
      </div>
    </div>
  )
}
export function AgentConversation({
  sessionId,
  matterId,
  onSent,
}: {
  sessionId?: string
  matterId: string | null
  onSent: (id: string) => void
}) {
  const client = useQueryClient()
  const detail = useQuery({
    ...sessionQueryOptions(sessionId ?? ''),
    enabled: Boolean(sessionId),
    refetchInterval: (query) => {
      const active = query.state.data?.session.activeRunId
      if (!active) return false
      return isRunStreamConnected(active) ? 15000 : 2000
    },
  })
  const store = usePersonalStore().data ?? null
  const device = useQuery(deviceSessionQueryOptions(store, sessionId ?? ''))
  const bottom = useRef<HTMLDivElement>(null)
  const sessionDetail = detail.data
  const activeRun = sessionDetail?.runs.find(
    (run) => run.id === sessionDetail.session.activeRunId,
  )
  const storedTurns = device.data?.turns ?? []
  const remainingRuns = detail.data?.runs.slice(storedTurns.length) ?? []
  useEffect(() => {
    if (!store || !sessionDetail) return
    const queryKey = deviceSessionQueryOptions(store, sessionId ?? '').queryKey
    void recordSessionTurns(store, sessionDetail)
      .then((wrote) => {
        if (wrote) void client.invalidateQueries({ queryKey })
      })
      .catch((error: unknown) => {
        console.warn('personal_store_record_failed', {
          reason: error instanceof Error ? error.message : 'unknown',
        })
      })
  }, [store, sessionDetail, client, sessionId])
  if (sessionId && detail.isPending)
    return <p className="text-meta text-muted">Loading conversation…</p>
  if (
    detail.error instanceof ApiError &&
    (detail.error.status === 404 || detail.error.status === 403)
  )
    return <ShellNotFound />
  if (detail.error) return <p role="alert">{detail.error.message}</p>
  return (
    <div
      className={
        sessionId ? 'flex min-h-0 flex-1 flex-col' : 'mb-auto flex flex-col'
      }
    >
      <div className="flex-1">
        {detail.data && matterId === null ? (
          <header className="mb-4 flex min-w-0 items-center gap-2">
            {matterId === null ? <PagePanelToggle /> : null}
            <h1 className="truncate text-title text-ink">
              {detail.data.session.title}
            </h1>
          </header>
        ) : null}
        {storedTurns.map((turn, index) => (
          <AgentTurn key={`device-${index}`} run={turn.run} />
        ))}
        {remainingRuns.map((run, index) => (
          <AgentTurn
            key={run.id}
            run={run}
            sessionId={sessionId}
            live={index === remainingRuns.length - 1}
          />
        ))}
      </div>
      <div ref={bottom} />
      <div
        className={
          sessionId
            ? 'sticky bottom-0 bg-surface py-4 before:pointer-events-none before:absolute before:inset-x-0 before:-top-8 before:h-8 before:bg-gradient-to-t before:from-surface before:to-transparent'
            : 'py-4'
        }
      >
        <AgentComposer
          sessionId={sessionId}
          session={detail.data?.session}
          matterId={detail.data?.session.matterId ?? matterId}
          live={Boolean(detail.data?.session.activeRunId)}
          waitingForApproval={activeRun?.status === 'waiting_for_approval'}
          showStarters={!sessionId && matterId === null}
          onSent={(id) => {
            onSent(id)
            requestAnimationFrame(() =>
              bottom.current?.scrollIntoView?.({ block: 'end' }),
            )
          }}
        />
      </div>
    </div>
  )
}
