import { describe, expect, it } from 'bun:test'
import { agentRunStreamMessageSchema } from '@obiter/contracts'
import { formatRunProgressLabel } from './agent-presence'
import { parseEventStreamChunk } from './agent-runs'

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
})
