import {
  useQuery,
  experimental_streamedQuery as streamedQuery,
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

interface LiveStreamState {
  readonly event: AgentSessionTraceEvent | null
  readonly draftText: string
  readonly progress: RunLiveProgress | null
}

export function useRunLiveStream(
  run: AgentSessionRun | undefined,
  live = true,
) {
  const streaming =
    live && (run?.status === 'queued' || run?.status === 'running')
  const { data: active } = useQuery({
    queryKey: sessionKeys.stream(streaming ? run.id : ''),
    enabled: streaming,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    queryFn: streamedQuery<
      z.infer<typeof presenceStreamMessageSchema>,
      LiveStreamState
    >({
      initialValue: { event: null, draftText: '', progress: null },
      streamFn: async function* ({ client, signal }) {
        if (!run) return
        try {
          yield* readLatestEvents(run.id, signal)
        } finally {
          if (!signal.aborted)
            void client.invalidateQueries({
              queryKey: sessionKeys.detail(run.sessionId),
            })
        }
      },
      reducer: (prev, message) => {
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
                ...(message.detail === undefined
                  ? {}
                  : { detail: message.detail }),
              },
            }
          case 'run':
            return prev
        }
      },
    }),
  })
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
