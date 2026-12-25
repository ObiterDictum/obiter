import { useCallback, useContext, useSyncExternalStore } from 'react'
import {
  QueryClientContext,
  useQuery,
  type QueryClient,
} from '@tanstack/react-query'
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
import { sessionKeys, sessionQueryOptions } from './agent-sessions'
import { trackSharedStreamReset } from './agent-stream-reset'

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
  readonly onOpen: () => void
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
  callbacks.onOpen()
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
  readonly event: AgentSessionTraceEvent | null
  readonly draftText: string
  readonly progress: RunLiveProgress | null
  readonly connected: boolean
}

const EMPTY_STREAM_STATE: LiveStreamState = {
  event: null,
  draftText: '',
  progress: null,
  connected: false,
}

interface SharedRunStream {
  state: LiveStreamState
  sessionId: string
  client: QueryClient | undefined
  readonly listeners: Set<() => void>
  readonly controller: AbortController
  untrack: () => void
}

const sharedStreams = new Map<string, SharedRunStream>()

function notifyStreamListeners(entry: SharedRunStream): void {
  for (const listener of entry.listeners) listener()
}

async function consumeRunStream(
  runId: string,
  entry: SharedRunStream,
): Promise<void> {
  let terminal = false
  let previousDraft = ''
  let attemptDraft = ''

  const updateState = (next: LiveStreamState) => {
    if (entry.controller.signal.aborted) return
    if (next === entry.state) return
    entry.state = next
    notifyStreamListeners(entry)
  }

  const batcher = createDraftDeltaBatcher((text) => {
    attemptDraft += text
    const draftText = previousDraft.startsWith(attemptDraft)
      ? previousDraft
      : attemptDraft
    if (draftText !== entry.state.draftText) {
      updateState({ ...entry.state, draftText })
    }
  })

  const onAbort = () => {
    batcher.cancel()
  }
  entry.controller.signal.addEventListener('abort', onAbort, { once: true })

  try {
    await runReconnectingStream({
      signal: entry.controller.signal,
      connect: (signal, onActivity) => {
        previousDraft = entry.state.draftText
        attemptDraft = ''
        return readLatestEvents(runId, signal, {
          onOpen: () => {
            if (!entry.state.connected) {
              updateState({ ...entry.state, connected: true })
            }
          },
          onActivity,
          onEvent: (event) => {
            batcher.flush()
            updateState({ ...entry.state, event })
          },
          onDraftDelta: (text) => batcher.push(text),
          onProgress: (progress) => {
            batcher.flush()
            updateState({ ...entry.state, progress })
          },
          onRun: (nextRun) => {
            if (nextRun.status !== 'queued' && nextRun.status !== 'running') {
              terminal = true
              if (entry.sessionId) {
                void entry.client?.invalidateQueries({
                  queryKey: sessionKeys.detail(entry.sessionId),
                })
              }
            }
          },
        })
      },
      onAttemptEnd: (error) => {
        batcher.flush()
        if (entry.state.connected) {
          updateState({ ...entry.state, connected: false })
        }
        if (error !== null) {
          console.warn('agent_run_stream_closed', {
            runId,
            reason: error instanceof Error ? error.message : 'unknown',
          })
        }
        if (!terminal && entry.sessionId) {
          void entry.client?.invalidateQueries({
            queryKey: sessionKeys.detail(entry.sessionId),
          })
        }
      },
      shouldReconnect: () => !terminal,
    })
  } finally {
    entry.controller.signal.removeEventListener('abort', onAbort)
    batcher.cancel()
    if (!entry.controller.signal.aborted && entry.state.connected) {
      updateState({ ...entry.state, connected: false })
    }
  }
}

function subscribeRunStream(
  runId: string,
  sessionId: string,
  client: QueryClient | undefined,
  listener: () => void,
): () => void {
  let entry = sharedStreams.get(runId)
  if (!entry) {
    const created: SharedRunStream = {
      state: EMPTY_STREAM_STATE,
      sessionId,
      client,
      listeners: new Set(),
      controller: new AbortController(),
      untrack: () => {},
    }
    created.untrack = trackSharedStreamReset(() => {
      created.untrack()
      created.controller.abort()
      created.state = EMPTY_STREAM_STATE
      if (sharedStreams.get(runId) === created) sharedStreams.delete(runId)
      notifyStreamListeners(created)
    })
    entry = created
    sharedStreams.set(runId, entry)
    void consumeRunStream(runId, entry)
  } else {
    if (sessionId) entry.sessionId = sessionId
    if (client) entry.client = client
  }
  entry.listeners.add(listener)
  return () => {
    entry.listeners.delete(listener)
    if (entry.listeners.size === 0) {
      entry.untrack()
      entry.controller.abort()
      if (sharedStreams.get(runId) === entry) sharedStreams.delete(runId)
    }
  }
}

export function isRunStreamConnected(runId: string): boolean {
  return sharedStreams.get(runId)?.state.connected === true
}

const serverSnapshot = () => EMPTY_STREAM_STATE

export function useRunLiveStream(
  run: AgentSessionRun | undefined,
  live = true,
  sessionId?: string,
) {
  const client = useContext(QueryClientContext)
  const streaming =
    live && (run?.status === 'queued' || run?.status === 'running')
  const runId = streaming ? run.id : null
  const resolvedSessionId = sessionId ?? run?.sessionId ?? ''
  const subscribe = useCallback(
    (listener: () => void) =>
      runId
        ? subscribeRunStream(runId, resolvedSessionId, client, listener)
        : () => {},
    [runId, resolvedSessionId, client],
  )
  const active = useSyncExternalStore(
    subscribe,
    () =>
      runId
        ? (sharedStreams.get(runId)?.state ?? EMPTY_STREAM_STATE)
        : EMPTY_STREAM_STATE,
    serverSnapshot,
  )
  return {
    presence: agentPresence(run, active.event),
    draftText: streaming ? active.draftText : '',
    progress: streaming ? active.progress : null,
  }
}

export function useRunPresence(
  run: AgentSessionRun | undefined,
  live = true,
  sessionId?: string,
) {
  return useRunLiveStream(run, live, sessionId).presence
}

export function useSessionPresence(sessionId: string | undefined) {
  const detail = useQuery({
    ...sessionQueryOptions(sessionId ?? ''),
    enabled: Boolean(sessionId),
  })
  return useRunPresence(detail.data?.runs.at(-1), true, sessionId)
}
