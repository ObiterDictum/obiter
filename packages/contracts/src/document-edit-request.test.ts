import { describe, expect, it } from 'bun:test'

import {
  DOCUMENT_EDIT_OPERATION_MAX_COUNT,
  documentCollaborationMergeRequestSchema,
  documentEditRequestSchema,
} from './index'

function operations(length: number) {
  return Array.from({ length }, () => ({
    type: 'replace_run_text' as const,
    runId: 'run_1',
    text: 'Revised',
  }))
}

describe('edit operations per request', () => {
  it('is limited to 100', () => {
    expect(DOCUMENT_EDIT_OPERATION_MAX_COUNT).toBe(100)
  })

  it.each([
    ['edit', documentEditRequestSchema, { baseVersionId: 'ver_1' }],
    [
      'merge',
      documentCollaborationMergeRequestSchema,
      { baseVersionId: 'ver_1', syncId: 'sync_1' },
    ],
  ])('accepts 100 and rejects 101 in one %s request', (_, schema, request) => {
    expect(
      schema.safeParse({ ...request, operations: operations(100) }).success,
    ).toBe(true)
    const tooMany = schema.safeParse({
      ...request,
      operations: operations(101),
    })
    expect(tooMany.success).toBe(false)
    expect(tooMany.error?.issues.map(({ path }) => path)).toEqual([
      ['operations'],
    ])
  })
})
