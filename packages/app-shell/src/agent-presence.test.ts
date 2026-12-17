import { describe, expect, it } from 'bun:test'
import { agentRunStreamMessageSchema } from '@obiter/contracts'
import {
  createDraftDeltaBatcher,
  formatRunProgressLabel,
} from './agent-presence'
import {
  parseEventJson,
  parseEventStreamChunk,
  runReconnectingStream,
  SSE_INITIAL_BACKOFF_MS,
  SSE_MAX_BACKOFF_MS,
} from './agent-runs'

describe('live agent run stream messages', () => {
  it('accepts draft_text_delta and progress SSE messages', () => {
    const delta = agentRunStreamMessageSchema.safeParse({
      type: 'draft_text_delta',
      unverified: true,
      text: 'The Supreme Court held ',
    })
    const progress = agentRunStreamMessageSchema.safeParse({
      type: 'progress',
      unverified: true,
      stage: 'tool_batch',
      detail: 'search_corpus',
    })

    expect(delta.success).toBe(true)
    expect(progress.success).toBe(true)

    const chunk = parseEventStreamChunk(
      'event: progress\ndata: {"type":"progress","unverified":true,"stage":"submission"}\n\nevent: draft_text_delta\ndata: {"type":"draft_text_delta","unverified":true,"text":"Hello"}\n\n',
    )
    expect(chunk.messages.length).toBe(2)
    expect(chunk.messages[0]?.type).toBe('progress')
    expect(chunk.messages[1]?.type).toBe('draft_text_delta')
  })

  it('formats human-readable progress labels for each stage', () => {
    expect(formatRunProgressLabel(null, 'queued')).toBe('Waiting to start…')
    expect(
      formatRunProgressLabel(
        { stage: 'tool_batch', detail: 'lookup_doctrine' },
        'running',
      ),
    ).toBe('Checking legal ontology and doctrines…')
    expect(
      formatRunProgressLabel(
        { stage: 'tool_batch', detail: 'search_corpus' },
        'running',
      ),
    ).toBe('Searching UK legal authorities…')
    expect(
      formatRunProgressLabel(
        { stage: 'tool_batch', detail: 'get_paragraph' },
        'running',
      ),
    ).toBe('Reading judgment passages…')
    expect(formatRunProgressLabel({ stage: 'submission' }, 'running')).toBe(
      'Verifying citations and claims…',
    )
  })

  it('throws a clear error instead of SyntaxError on malformed SSE JSON', () => {
    expect(() =>
      parseEventJson('{not-json', agentRunStreamMessageSchema),
    ).toThrow('The agent run stream sent malformed JSON.')
    expect(() =>
      parseEventStreamChunk('event: progress\ndata: {broken\n\n'),
    ).toThrow('The agent run stream sent malformed JSON.')
  })

  it('reconnects with bounded exponential backoff and resets delay after valid activity', async () => {
    const controller = new AbortController()
    const delays: number[] = []
    const attemptErrors: unknown[] = []
    let attempt = 0

    await runReconnectingStream({
      signal: controller.signal,
      initialDelayMs: SSE_INITIAL_BACKOFF_MS,
      maxDelayMs: 2_000,
      wait: async (ms) => {
        delays.push(ms)
      },
      onAttemptEnd: (error) => {
        attemptErrors.push(error)
      },
      connect: async (_signal, onActivity) => {
        attempt += 1
        if (attempt <= 3) {
          throw new Error(`transient-${attempt}`)
        }
        if (attempt === 4) {
          onActivity()
          return
        }
        if (attempt === 5) {
          throw new Error('after-reset')
        }
        controller.abort()
      },
    })

    expect(attempt).toBe(6)
    expect(delays).toEqual([500, 1_000, 2_000, 500, 1_000])
    expect(attemptErrors).toHaveLength(5)
    expect(attemptErrors[3]).toBeNull()
    expect(SSE_MAX_BACKOFF_MS).toBe(10_000)
  })

  it('stops reconnecting when shouldReconnect returns false', async () => {
    const controller = new AbortController()
    const delays: number[] = []
    let attempts = 0

    await runReconnectingStream({
      signal: controller.signal,
      wait: async (ms) => {
        delays.push(ms)
      },
      shouldReconnect: () => attempts < 2,
      connect: async () => {
        attempts += 1
      },
    })

    expect(attempts).toBe(2)
    expect(delays).toEqual([SSE_INITIAL_BACKOFF_MS])
  })

  it('batches rapid draft deltas into a single flush and flushes synchronously on demand', () => {
    const flushed: string[] = []
    const scheduled: Array<() => void> = []
    let cancelledCount = 0

    const batcher = createDraftDeltaBatcher(
      (text) => flushed.push(text),
      (cb) => {
        scheduled.push(cb)
        return () => {
          cancelledCount += 1
          scheduled.length = 0
        }
      },
    )

    batcher.push('The ')
    batcher.push('Court ')
    batcher.push('held.')
    expect(flushed).toEqual([])
    expect(scheduled).toHaveLength(1)

    scheduled.shift()?.()
    expect(flushed).toEqual(['The Court held.'])

    batcher.push('Next ')
    batcher.push('sentence.')
    batcher.flush()
    expect(flushed).toEqual(['The Court held.', 'Next sentence.'])
    expect(cancelledCount).toBe(1)

    batcher.push('Discarded')
    batcher.cancel()
    batcher.flush()
    expect(flushed).toEqual(['The Court held.', 'Next sentence.'])
  })
})
