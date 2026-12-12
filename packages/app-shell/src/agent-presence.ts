import { useCallback, useSyncExternalStore } from 'react'
import {
  useQuery,
  useQueryClient,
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
import { parseEventStreamData } from './agent-runs'
import { sessionQueryOptions, sessionKeys } from './agent-sessions'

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

async function* readLatestEvents(runId: string, signal: AbortSignal) {
  const response = await apiFetchEventStream(
    `/api/agent-runs/${encodeURIComponent(runId)}/events`,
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
      const parsed = presenceStreamMessageSchema.safeParse(JSON.parse(data))
      if (!parsed.success)
        throw new Error('The agent run stream sent an unrecognised message.')
      yield parsed.data
    }
  }
}

type PresenceStreamMessage = z.infer<typeof presenceStreamMessageSchema>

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
  readonly listeners: Set<() => void>
  readonly controller: AbortController
}

const sharedStreams = new Map<string, SharedRunStream>()

function applyStreamMessage(
  prev: LiveStreamState,
  message: PresenceStreamMessage,
): LiveStreamState {
  switch (message.type) {
    case 'event':
      return { ...prev, event: message.event }
    case 'draft_text_delta':
      return { ...prev, draftText: prev.draftText + message.text }
    case 'progress':
      return {
        ...prev,
        progress: {
          stage: message.stage,
          ...(message.detail === undefined ? {} : { detail: message.detail }),
        },
      }
    case 'run':
      return prev
  }
}

function notifyStreamListeners(entry: SharedRunStream): void {
  for (const listener of entry.listeners) listener()
}

async function consumeRunStream(
  runId: string,
  sessionId: string,
  entry: SharedRunStream,
  client: QueryClient,
): Promise<void> {
  try {
    for await (const message of readLatestEvents(
      runId,
      entry.controller.signal,
    )) {
      if (entry.controller.signal.aborted) return
      const next = applyStreamMessage(entry.state, message)
      if (next !== entry.state) {
        entry.state = next
        notifyStreamListeners(entry)
      }
    }
  } catch (error: unknown) {
    if (!entry.controller.signal.aborted) {
      console.warn('agent_run_stream_closed', {
        runId,
        reason: error instanceof Error ? error.message : 'unknown',
      })
    }
  } finally {
    if (entry.state.connected) {
      entry.state = { ...entry.state, connected: false }
      notifyStreamListeners(entry)
    }
    if (!entry.controller.signal.aborted) {
      void client.invalidateQueries({
        queryKey: sessionKeys.detail(sessionId),
      })
    }
  }
}

function subscribeRunStream(
  runId: string,
  sessionId: string,
  client: QueryClient,
  listener: () => void,
): () => void {
  let entry = sharedStreams.get(runId)
  if (!entry) {
    entry = {
      state: { ...EMPTY_STREAM_STATE, connected: true },
      listeners: new Set(),
      controller: new AbortController(),
    }
    sharedStreams.set(runId, entry)
    void consumeRunStream(runId, sessionId, entry, client)
  }
  entry.listeners.add(listener)
  return () => {
    entry.listeners.delete(listener)
    if (entry.listeners.size === 0) {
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
) {
  const client = useQueryClient()
  const streaming =
    live && (run?.status === 'queued' || run?.status === 'running')
  const runId = streaming ? run.id : null
  const sessionId = run?.sessionId ?? ''
  const subscribe = useCallback(
    (listener: () => void) =>
      runId ? subscribeRunStream(runId, sessionId, client, listener) : () => {},
    [runId, sessionId, client],
  )
  const getSnapshot = useCallback(
    () =>
      runId
        ? (sharedStreams.get(runId)?.state ?? EMPTY_STREAM_STATE)
        : EMPTY_STREAM_STATE,
    [runId],
  )
  const active = useSyncExternalStore(subscribe, getSnapshot, serverSnapshot)
  return {
    presence: agentPresence(run, active.event),
    draftText: streaming ? active.draftText : '',
    progress: streaming ? active.progress : null,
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
