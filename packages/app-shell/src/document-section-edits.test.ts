import '@obiter/test-dom'
import { describe, expect, it } from 'bun:test'
import { emptyDraftState } from './document-save-plan'
import { readDocumentDraft, writeDocumentDraft } from './document-draft-store'
import { MapStorage, scope } from './document-draft-store-test-support'
import { emptyFormatDrafts } from './document-format-types'

describe('section and break save planning', () => {
  it('round-trips section and break drafts through persistence', () => {
    const storage = new MapStorage()
    const state = {
      ...emptyDraftState(),
      format: {
        ...emptyFormatDrafts,
        section: { orientation: 'landscape' as const },
      },
      breaks: [
        { id: 'b1', paragraphId: 'p1', offset: 2, kind: 'page' as const },
      ],
    }
    expect(
      writeDocumentDraft(storage, scope, {
        baseVersionId: 'ver_1',
        state,
        held: [],
      }),
    ).toBe(true)
    const restored = readDocumentDraft(storage, scope, 'ver_1')
    expect(restored.status).toBe('restored')
    if (restored.status !== 'restored') return
    expect(restored.state.format.section).toEqual({ orientation: 'landscape' })
    expect(restored.state.breaks).toEqual([
      { id: 'b1', paragraphId: 'p1', offset: 2, kind: 'page' },
    ])
  })
})
