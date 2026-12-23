import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import {
  agentPresence,
  agentRunDraftTextDeltaSchema,
  agentRunProgressMessageSchema,
  agentSessionRunSchema,
  agentSessionTraceEventSchema,
  type AgentSessionRun,
  type AgentSessionTraceEvent,
} from '@obiter/contracts'
import { apiFetchEventStream } from './api'
import {
  parseEventJson,
  parseEventStreamData,
  runReconnectingStream,
} from './agent-runs'
import { sessionQueryOptions } from './agent-sessions'

const presenceStreamMessageSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('event'),
      event: agentSessionTraceEventSchema,
    })
    .strict(),
  z.object({ type: z.literal('run'), run: agentSessionRunSchema }).strict(),
  agentRunDraftTextDeltaSchema,
  agentRunProgressMessageSchema,
])

export interface RunLiveProgress {
  readonly stage: string
  readonly detail?: string
}

export function formatRunProgressLabel(
  progress: RunLiveProgress | null,
  status: AgentSessionRun['status'],
): string {
  if (status === 'queued') return 'Waiting to start…'
  if (!progress) return 'Researching your question…'
  if (progress.stage === 'tool_batch') {
    const detail = progress.detail ?? ''
    if (detail.includes('lookup_doctrine') || detail.includes('query_law_map'))
      return 'Checking legal ontology and doctrines…'
    if (
      detail.includes('search_corpus') ||
      detail.includes('search_legislation')
    )
      return 'Searching UK legal authorities…'
    if (
      detail.includes('get_paragraph') ||
      detail.includes('read_authority') ||
      detail.includes('read_legislation')
    )
      return 'Reading judgment passages…'
    return 'Gathering legal authorities…'
  }
  if (progress.stage === 'submission') return 'Verifying citations and claims…'
  if (progress.stage === 'model_call') return 'Drafting legal analysis…'
  return 'Researching your question…'
}

export interface DraftDeltaBatcher {
  push(text: string): void
  flush(): void
  cancel(): void
}

export function createDraftDeltaBatcher(
  onFlush: (text: string) => void,
  schedule?: (cb: () => void) => () => void,
): DraftDeltaBatcher {
  let pending = ''
  let cancelScheduled: (() => void) | null = null

  const defaultSchedule = (cb: () => void): (() => void) => {
    if (typeof requestAnimationFrame === 'function') {
      const id = requestAnimationFrame(cb)
      return () => cancelAnimationFrame(id)
    }
    const id = setTimeout(cb, 16)
    return () => clearTimeout(id)
  }

  const scheduleFn = schedule ?? defaultSchedule

  const flush = () => {
    if (cancelScheduled) {
      cancelScheduled()
      cancelScheduled = null
    }
    if (pending === '') return
    const chunk = pending
    pending = ''
    onFlush(chunk)
  }

  const push = (text: string) => {
    if (text === '') return
    pending += text
    if (!cancelScheduled) {
      cancelScheduled = scheduleFn(() => {
        cancelScheduled = null
        flush()
      })
    }
  }

  const cancel = () => {
    if (cancelScheduled) {
      cancelScheduled()
      cancelScheduled = null
    }
    pending = ''
  }

  return { push, flush, cancel }
}

interface StreamCallbacks {
  readonly onActivity: () => void
  readonly onEvent: (event: AgentSessionTraceEvent) => void
  readonly onDraftDelta: (text: string) => void
  readonly onProgress: (progress: RunLiveProgress) => void
  readonly onRun?: (run: AgentSessionRun) => void
}

async function readLatestEvents(
  runId: string,
  signal: AbortSignal,
  callbacks: StreamCallbacks,
) {
  const response = await apiFetchEventStream(
    `/api/agent-runs/${encodeURIComponent(runId)}/events?claimCheckStatus=1`,
    { signal },
  )
  if (!response.body) return
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) return
    const chunk = parseEventStreamData(buffer + value)
    buffer = chunk.rest
    for (const data of chunk.data) {
      const message = parseEventJson(data, presenceStreamMessageSchema)
      callbacks.onActivity()
      if (message.type === 'event') callbacks.onEvent(message.event)
      else if (message.type === 'draft_text_delta')
        callbacks.onDraftDelta(message.text)
      else if (message.type === 'progress')
        callbacks.onProgress({
          stage: message.stage,
          ...(message.detail !== undefined ? { detail: message.detail } : {}),
        })
      else callbacks.onRun?.(message.run)
    }
  }
}

interface LiveStreamState {
  readonly runId: string
  readonly event: AgentSessionTraceEvent | null
  readonly draftText: string
  readonly progress: RunLiveProgress | null
}

export function useRunLiveStream(
  run: AgentSessionRun | undefined,
  live = true,
) {
  const [state, setState] = useState<LiveStreamState | null>(null)
  const runId = run?.id
  const streaming =
    live && (run?.status === 'queued' || run?.status === 'running')
  useEffect(() => {
    if (!runId || !streaming) return
    const controller = new AbortController()
    let terminal = false
    const batcher = createDraftDeltaBatcher((text) => {
      setState((prev) => ({
        runId,
        event: prev?.runId === runId ? prev.event : null,
        draftText: (prev?.runId === runId ? prev.draftText : '') + text,
        progress: prev?.runId === runId ? prev.progress : null,
      }))
    })
    void runReconnectingStream({
      signal: controller.signal,
      connect: (signal, onActivity) =>
        readLatestEvents(runId, signal, {
          onActivity,
          onEvent: (event) => {
            batcher.flush()
            setState((prev) => ({
              runId,
              event,
              draftText: prev?.runId === runId ? prev.draftText : '',
              progress: prev?.runId === runId ? prev.progress : null,
            }))
          },
          onDraftDelta: (text) => batcher.push(text),
          onProgress: (progress) => {
            batcher.flush()
            setState((prev) => ({
              runId,
              event: prev?.runId === runId ? prev.event : null,
              draftText: prev?.runId === runId ? prev.draftText : '',
              progress,
            }))
          },
          onRun: (nextRun) => {
            if (nextRun.status !== 'queued' && nextRun.status !== 'running') {
              terminal = true
            }
          },
        }),
      onAttemptEnd: (error) => {
        batcher.flush()
        if (error !== null) {
          console.warn('agent_run_stream_closed', {
            runId,
            reason: error instanceof Error ? error.message : 'unknown',
          })
        }
      },
      shouldReconnect: () => !terminal,
    })
    return () => {
      controller.abort()
      batcher.flush()
    }
  }, [runId, streaming])

  const active = state && state.runId === runId ? state : null
  return {
    presence: agentPresence(run, active?.event ?? null),
    draftText: streaming ? (active?.draftText ?? '') : '',
    progress: streaming ? (active?.progress ?? null) : null,
  }
}

export function useRunPresence(run: AgentSessionRun | undefined, live = true) {
  return useRunLiveStream(run, live).presence
}

export function useSessionPresence(sessionId: string | undefined) {
  const detail = useQuery({
    ...sessionQueryOptions(sessionId ?? ''),
    enabled: Boolean(sessionId),
  })
  return useRunPresence(detail.data?.runs.at(-1))
}
