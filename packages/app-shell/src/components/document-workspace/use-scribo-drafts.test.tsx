import '@obiter/test-dom'
import { vi } from '../../../../../scripts/test/vitest-compat'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { createSyntheticDocx, parseDocx } from '@scribo/ooxml'
import {
  documentEditBatches,
  documentEditRequestSchema,
  type DocumentEditOperation,
} from '@obiter/contracts'
import {
  clearStoredDocumentDraftsForUser,
  resumeDocumentDraftWrites,
  suspendDocumentDraftWrites,
} from '../../document-draft-identity'
import { emptyDraftState } from '../../document-draft-state'
import { SAVE_UNCONFIRMED, useScriboDrafts } from './use-scribo-drafts'

const identity = { organisationId: 'org', userId: 'user', documentId: 'doc' }
const { model } = await parseDocx(
  await createSyntheticDocx([{ text: 'First', paraId: '00000001' }]),
)
const original = { documentId: 'doc', versionId: 'v1', versionNumber: 1, model }
const next = { ...original, versionId: 'v2', versionNumber: 2 }
const runId = model.stories[0]?.paragraphs[0]?.runs[0]?.id ?? ''
const operation = { type: 'replace_run_text', runId, text: 'Unsaved' } as const
const state = { ...emptyDraftState(), drafts: { [runId]: 'Unsaved' } }
const draft = { editor: state, format: state.format }

function savedAs(text: string) {
  const saved = structuredClone(model)
  const paragraph = saved.stories[0]?.paragraphs[0]
  if (paragraph) paragraph.id = 'renamed'
  const run = paragraph?.runs[0]
  if (run) Object.assign(run, { id: 'saved', text })
  return { ...next, model: saved }
}

function mount(scope = identity) {
  return renderHook((version) => useScriboDrafts(scope, version), {
    initialProps: original,
  })
}
beforeEach(() => {
  resumeDocumentDraftWrites()
  window.localStorage.clear()
  window.sessionStorage.clear()
})
afterEach(() => {
  cleanup()
  resumeDocumentDraftWrites()
  window.localStorage.clear()
  window.sessionStorage.clear()
})

describe('Scribo recovery', () => {
  it('restores unsaved edits after reload and removes them after commit', () => {
    const first = mount()
    act(() => {
      first.result.current.change([operation], draft)
    })
    first.unmount()
    const second = mount()
    expect(second.result.current.active?.state.drafts).toEqual(state.drafts)
    act(() => {
      second.result.current.sending()
      second.result.current.committed('v2')
    })
    second.unmount()
    expect(mount().result.current.active).toBeUndefined()
  })
  it('clears the last owned revision when a newer edit saves after a quota failure', () => {
    const session = mount()
    act(() => {
      session.result.current.change([operation], draft)
    })
    const quota = vi
      .spyOn(window.Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('QuotaExceededError')
      })
    try {
      act(() => {
        session.result.current.change([{ ...operation, text: 'New' }], {
          ...draft,
          editor: { ...state, drafts: { [runId]: 'New' } },
        })
      })
      expect(session.result.current.memoryOnly).toBe(true)
      act(() => {
        session.result.current.sending()
        session.result.current.committed('v2')
      })
    } finally {
      quota.mockRestore()
    }
    session.unmount()
    expect(mount().result.current.active).toBeUndefined()
  })
  it('moves only what was typed since the save onto the saved version', () => {
    const session = mount()
    const type = (text: string) =>
      act(() => {
        session.result.current.change([{ ...operation, text }], {
          ...draft,
          editor: { ...state, drafts: { [runId]: text } },
        })
      })
    type('Unsaved')
    act(() => session.result.current.sending())
    type('Unsaved later')
    act(() => session.result.current.committed('v2'))
    expect(session.result.current.dirty).toBe(true)

    session.unmount()
    const reopened = mount()
    expect(reopened.result.current.active?.state.drafts[runId]).toBe(
      'Unsaved later',
    )
    reopened.unmount()

    const again = mount()
    act(() => again.result.current.sending())
    act(() => {
      again.result.current.change(
        [{ ...operation, text: 'Unsaved later on' }],
        {
          ...draft,
          editor: { ...state, drafts: { [runId]: 'Unsaved later on' } },
        },
      )
      again.result.current.committed('v2')
    })
    again.rerender(savedAs('Unsaved later'))
    expect(again.result.current.base.versionId).toBe('v2')
    expect(again.result.current.active?.state.drafts).toEqual({
      saved: 'Unsaved later on',
    })
  })
  it('leaves nothing unsaved when nothing was typed since the save', () => {
    const session = mount()
    act(() => {
      session.result.current.change([operation], draft)
    })
    act(() => {
      session.result.current.sending()
      session.result.current.committed('v2')
    })
    expect(session.result.current.dirty).toBe(false)
    session.rerender(savedAs('Unsaved'))
    expect(session.result.current.active).toBeUndefined()
    expect(session.result.current.base.versionId).toBe('v2')
  })
  const empty = { editor: emptyDraftState(), format: emptyDraftState().format }
  const added = {
    ...draft,
    editor: {
      ...emptyDraftState(),
      inserts: [
        {
          clientId: 'new',
          afterParagraphId: model.stories[0]?.paragraphs[0]?.id ?? '',
          text: 'Added',
        },
      ],
    },
  }
  function savedWithAdded() {
    const saved = savedAs('First')
    const paragraphs = saved.model.stories[0]?.paragraphs
    const copy = structuredClone(paragraphs?.[0])
    if (!paragraphs || !copy) throw new Error('Missing paragraph')
    copy.id = 'added'
    copy.runs = copy.runs.map((run) => ({ ...run, id: 'a', text: 'Added' }))
    paragraphs.push(copy)
    return saved
  }
  it.each([
    ['words', 'the save is confirmed', draft],
    ['words', 'the saved version loads', draft],
    ['a new paragraph', 'the save is confirmed', added],
    ['a new paragraph', 'the saved version loads', added],
  ] as const)('keeps an undo of %s made before %s', (what, stage, typed) => {
    const session = mount()
    const { current } = session.result
    act(() => {
      current.change([operation], typed)
    })
    act(() => session.result.current.sending())
    if (stage === 'the saved version loads')
      act(() => session.result.current.committed('v2'))
    act(() => {
      session.result.current.change([], empty)
    })
    expect(session.result.current.dirty).toBe(true)
    if (stage === 'the save is confirmed')
      act(() => session.result.current.committed('v2'))
    session.rerender(what === 'words' ? savedAs('Unsaved') : savedWithAdded())
    expect(session.result.current.base.versionId).toBe('v2')
    expect(session.result.current.active?.state).toMatchObject(
      what === 'words'
        ? { drafts: { saved: 'First' } }
        : { deletedParagraphIds: ['added'] },
    )
  })
  it('keeps what is typed after undoing everything during a save', () => {
    const session = mount()
    act(() => {
      session.result.current.change([operation], draft)
    })
    act(() => session.result.current.sending())
    act(() => {
      session.result.current.change([], empty)
    })
    act(() => {
      session.result.current.change([operation], {
        ...draft,
        editor: { ...state, drafts: { [runId]: 'First again' } },
      })
    })
    act(() => session.result.current.committed('v2'))
    session.rerender(savedAs('Unsaved'))
    expect(session.result.current.active?.state.drafts).toEqual({
      saved: 'First again',
    })
  })
  it.each([
    ['is refused', true],
    ['is cut off', false],
  ])(
    'has nothing left to save after undoing everything when the save %s',
    (_how, refused) => {
      const session = mount()
      act(() => {
        session.result.current.change([operation], draft)
      })
      act(() => session.result.current.sending())
      const { failed } = session.result.current
      act(() => {
        session.result.current.change([], empty)
      })
      act(() => failed(refused))
      expect(session.result.current.active).toBeUndefined()
      session.unmount()
      expect(mount().result.current.active).toBeUndefined()
    },
  )
  it('raises no warning when someone else saves before the saved version loads', () => {
    const session = mount()
    act(() => {
      session.result.current.change([operation], draft)
    })
    act(() => session.result.current.sending())
    act(() => session.result.current.committed('v2'))
    session.rerender({
      ...savedAs('Theirs'),
      versionId: 'v3',
      versionNumber: 3,
    })
    expect(session.result.current.base.versionId).toBe('v3')
    expect(session.result.current.dirty).toBe(false)
    expect(session.result.current.memoryOnly).toBe(false)
  })
  it.each([
    ['confirmed', 'v2'],
    ['still unconfirmed', SAVE_UNCONFIRMED],
  ])(
    'remembers which edits went with a save when the page closes with it %s',
    (stage, id) => {
      const session = mount()
      act(() => {
        session.result.current.change([operation], draft)
      })
      act(() => session.result.current.sending())
      act(() => {
        session.result.current.change([operation], {
          ...draft,
          editor: { ...state, drafts: { [runId]: 'Unsaved later' } },
        })
      })
      if (stage === 'confirmed')
        act(() => session.result.current.committed('v2'))
      session.unmount()
      const reopened = renderHook(() =>
        useScriboDrafts(identity, savedAs('Unsaved')),
      )
      const parked = reopened.result.current.recovery?.items[0]?.draftId ?? ''
      expect(reopened.result.current.read(parked)).toMatchObject({
        state: { drafts: { [runId]: 'Unsaved later' } },
        held: [{ id, state: { drafts: state.drafts } }],
      })
    },
  )
  it('isolates identities and prevents a late editor callback from rewriting drafts after sign-out', () => {
    const first = mount()
    act(() => {
      first.result.current.change([operation], draft)
    })
    first.unmount()
    for (const different of [
      { organisationId: 'org2' },
      { userId: 'user2' },
      { documentId: 'doc2' },
    ]) {
      const other = mount({ ...identity, ...different })
      expect(other.result.current.active).toBeUndefined()
      other.unmount()
    }
    const second = mount()
    expect(second.result.current.active).toBeDefined()
    suspendDocumentDraftWrites()
    clearStoredDocumentDraftsForUser(identity.userId)
    act(() => {
      second.result.current.change([operation], draft)
    })
    second.unmount()
    expect(mount().result.current.active).toBeUndefined()
  })
  it('keeps the original base through a newer arrival and parks the edits only on explicit review', () => {
    const session = mount()
    act(() => {
      session.result.current.change([operation], draft)
    })
    session.rerender(next)
    expect(session.result.current.base.versionId).toBe('v1')
    expect(session.result.current.active?.operations).toEqual([operation])
    act(() => session.result.current.reviewLatest())
    expect(session.result.current.base.versionId).toBe('v2')
    expect(session.result.current.active).toBeUndefined()
    const id = session.result.current.recovery?.items[0]?.draftId ?? ''
    expect(session.result.current.read(id)?.state.drafts).toEqual(state.drafts)
    act(() => session.result.current.restore(state, id, true))
    expect(session.result.current.active?.base.versionId).toBe('v2')
    expect(session.result.current.active?.state.drafts).toEqual(state.drafts)
    expect(session.result.current.recovery?.items).toHaveLength(0)
  })
})
describe('Scribo atomic save', () => {
  it('preserves order and one base across validated batches and retries the same payload', () => {
    const operations: DocumentEditOperation[] = Array.from(
      { length: 201 },
      (_, i) => ({ ...operation, text: String(i) }),
    )
    const request = { baseVersionId: 'v1', operations }
    const batches = documentEditBatches(request)
    if (!Array.isArray(batches)) throw new Error('Expected batches')
    expect(
      batches.map(
        (batch) => documentEditRequestSchema.parse(batch).operations.length,
      ),
    ).toEqual([100, 100, 1])
    expect(batches.every((batch) => batch.baseVersionId === 'v1')).toBe(true)
    expect(batches.flatMap((batch) => batch.operations)).toEqual(operations)
    expect(documentEditBatches(request)).toEqual(batches)
    expect(
      documentEditBatches({ ...request, operations: operations.slice(0, 100) }),
    ).toEqual(batches[0])
  })
})
