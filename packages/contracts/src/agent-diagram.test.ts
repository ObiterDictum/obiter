import { describe, expect, it } from 'bun:test'
import { agentSessionRunSchema } from './agent-run'
import { caseLawEvidence, completedRun } from './agent-session-test-fixtures'

describe('agent diagram and staged document creation contracts', () => {
  it('rejects a diagram block referencing unsupplied evidence', () => {
    const parsed = agentSessionRunSchema.safeParse(
      completedRun({
        evidence: [caseLawEvidence],
        deliverables: [
          {
            kind: 'diagram',
            title: 'Broken diagram',
            layout: 'graph',
            nodes: [
              {
                id: 'n1',
                label: 'Authority',
                target: { evidenceId: 'ev_missing' },
              },
            ],
            edges: [
              {
                id: 'e1',
                from: 'n1',
                to: 'n1',
                label: 'applies',
                evidenceIds: ['ev_missing'],
              },
            ],
          },
        ],
      }),
    )
    expect(parsed.success).toBe(false)
  })
})
