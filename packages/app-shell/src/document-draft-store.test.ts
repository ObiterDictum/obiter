import '@obiter/test-dom'
import { beforeEach, describe, expect, it } from 'bun:test'
import {
  DOCUMENT_DRAFT_SCHEMA_VERSION,
  clearAllDocumentDrafts,
  clearDocumentDraft,
  clearStoredDocumentDrafts,
  documentDraftKey,
  listDocumentDrafts,
  readDocumentDraft,
  rememberDocumentDraftUser,
  touchDocumentDraftWriterClaim,
  writeDocumentDraft,
} from './document-draft-store'
import { pendingEmphasisSchema } from './document-draft-emphasis'
import {
  MapStorage,
  scope,
  stateWithText,
} from './document-draft-store-test-support'
import { runPropertiesFromFragments } from './document-edits'

describe('document draft keys', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('scopes by schema version, organisation, user, document and tab', () => {
    const key = documentDraftKey(scope)
    expect(key).toBe(
      `obiter.document-draft.${String(DOCUMENT_DRAFT_SCHEMA_VERSION)}.org_1.usr_1.doc_1.tab_1`,
    )
    expect(documentDraftKey({ ...scope, tabId: 'tab_2' })).not.toBe(key)
    expect(documentDraftKey({ ...scope, documentId: 'doc_2' })).not.toBe(key)
    expect(documentDraftKey({ ...scope, userId: 'usr_2' })).not.toBe(key)
    expect(documentDraftKey({ ...scope, organisationId: 'org_2' })).not.toBe(
      key,
    )
  })
})

describe('document draft persistence', () => {
  it('round-trips a draft and its held changes', () => {
    const storage = new MapStorage()
    const held = [
      {
        id: 'held_1',
        label: 'a paragraph deletion',
        reason: 'The server rejected this change.',
        createdAt: '2026-09-14T00:00:00.000Z',
        state: stateWithText('held'),
      },
    ]
    expect(
      writeDocumentDraft(storage, scope, {
        baseVersionId: 'ver_1',
        state: stateWithText('hello'),
        held,
      }),
    ).toBe(true)

    const restored = readDocumentDraft(storage, scope, 'ver_1')
    expect(restored.status).toBe('restored')
    if (restored.status !== 'restored') throw new Error('expected restored')
    expect(restored.state.drafts).toEqual({ r1: 'hello' })
    expect(restored.state.format.paragraphStyles).toEqual({ p1: 'Heading1' })
    expect(restored.held).toEqual(held)
  })

  it('round-trips a draft carrying the full character-formatting emphasis', () => {
    const storage = new MapStorage()
    const state = stateWithText('hello')
    state.format.emphasis = [
      {
        runId: 'r1',
        bold: true,
        italic: false,
        underline: null,
        strikethrough: true,
        fontFamily: 'Georgia',
        fontSize: 28,
        colour: 'FF0000',
        highlight: 'yellow',
        vertAlign: 'superscript',
        smallCaps: true,
      },
    ]
    expect(
      writeDocumentDraft(storage, scope, {
        baseVersionId: 'ver_1',
        state,
        held: [],
      }),
    ).toBe(true)

    const restored = readDocumentDraft(storage, scope, 'ver_1')
    expect(restored.status).toBe('restored')
    if (restored.status !== 'restored') throw new Error('expected restored')
    expect(restored.state.format.emphasis).toEqual(state.format.emphasis)
  })

  it('round-trips a draft carrying pending paragraph layout', () => {
    const storage = new MapStorage()
    const state = stateWithText('hello')
    state.format.paragraphFormats = {
      p1: {
        alignment: 'center',
        lineSpacing: { line: 360, lineRule: 'auto' },
        indentation: { left: 720, right: null, firstLine: null, hanging: 720 },
      },
      p2: { indentation: { firstLine: null, hanging: null } },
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
    if (restored.status !== 'restored') throw new Error('expected restored')
    expect(restored.state.format.paragraphFormats).toEqual(
      state.format.paragraphFormats,
    )
  })

  it('round-trips a draft carrying a pending section change', () => {
    const storage = new MapStorage()
    const state = stateWithText('hello')
    state.format.section = {
      margins: { top: 1440, left: null },
      orientation: 'landscape',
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
    if (restored.status !== 'restored') throw new Error('expected restored')
    expect(restored.state.format.section).toEqual(state.format.section)
  })

  it('round-trips a draft whose emphasis came from an out-of-contract run', () => {
    const storage = new MapStorage()
    const state = stateWithText('hello')
    const properties = runPropertiesFromFragments([
      `<w:rPr><w:rFonts w:ascii="${'A'.repeat(80)}"/><w:sz w:val="4000"/></w:rPr>`,
    ])
    expect(properties.fontFamily).toBeNull()
    expect(properties.fontSize).toBeNull()
    state.format.emphasis = [{ runId: 'r1', ...properties }]
    expect(
      writeDocumentDraft(storage, scope, {
        baseVersionId: 'ver_1',
        state,
        held: [],
      }),
    ).toBe(true)

    const restored = readDocumentDraft(storage, scope, 'ver_1')
    expect(restored.status).toBe('restored')
    if (restored.status !== 'restored') throw new Error('expected restored')
    expect(restored.state.format.emphasis).toEqual(state.format.emphasis)
  })

  it('matches the edit contract on font family XML-text validity', () => {
    expect(
      pendingEmphasisSchema.safeParse({
        runId: 'r1',
        fontFamily: 'A&B',
      }).success,
    ).toBe(true)
    expect(
      pendingEmphasisSchema.safeParse({
        runId: 'r1',
        fontFamily: 'Bad\u0001Name',
      }).success,
    ).toBe(false)
  })

  it('parks a stale draft so new work in the same tab still persists', () => {
    const storage = new MapStorage()
    writeDocumentDraft(storage, scope, {
      baseVersionId: 'ver_1',
      state: stateWithText('stale work'),
      held: [],
    })
    expect(readDocumentDraft(storage, scope, 'ver_2').status).toBe('stale')
    expect(
      writeDocumentDraft(storage, scope, {
        baseVersionId: 'ver_2',
        state: stateWithText('new work'),
        held: [],
      }),
    ).toBe(true)
    const restored = readDocumentDraft(storage, scope, 'ver_2')
    expect(restored.status === 'restored' && restored.state.drafts).toEqual({
      r1: 'new work',
    })
    clearDocumentDraft(storage, scope)
    expect(
      listDocumentDrafts(storage, scope).some(
        (item) => item.status === 'parked',
      ),
    ).toBe(true)
    expect(readDocumentDraft(storage, scope, 'ver_2')).toEqual({
      status: 'stale',
      baseVersionId: 'ver_1',
    })
  })

  it('refuses a payload that names another user, organisation or document', () => {
    for (const foreign of [
      { organisationId: 'org_2' },
      { userId: 'usr_2' },
      { documentId: 'doc_2' },
    ]) {
      const storage = new MapStorage()
      const foreignScope = { ...scope, ...foreign }
      writeDocumentDraft(storage, foreignScope, {
        baseVersionId: 'ver_1',
        state: stateWithText('someone else'),
        held: [],
      })
      const key = documentDraftKey(scope)
      storage.entries.set(
        key,
        storage.getItem(documentDraftKey(foreignScope)) ?? '',
      )
      expect(readDocumentDraft(storage, scope, 'ver_1')).toEqual({
        status: 'empty',
      })
      expect(storage.getItem(key)).toBeNull()
    }
  })

  it('keeps two tabs on one document independent', () => {
    const storage = new MapStorage()
    const tabA = { ...scope, tabId: 'tab_a' }
    const tabB = { ...scope, tabId: 'tab_b' }
    writeDocumentDraft(storage, tabA, {
      baseVersionId: 'ver_1',
      state: stateWithText('from tab a'),
      held: [],
    })
    writeDocumentDraft(storage, tabB, {
      baseVersionId: 'ver_1',
      state: stateWithText('from tab b'),
      held: [],
    })
    touchDocumentDraftWriterClaim(storage, 'tab_a', 'instance-a')
    touchDocumentDraftWriterClaim(storage, 'tab_b', 'instance-b')

    const a = readDocumentDraft(storage, tabA, 'ver_1')
    const b = readDocumentDraft(storage, tabB, 'ver_1')
    expect(a.status === 'restored' && a.state.drafts).toEqual({
      r1: 'from tab a',
    })
    expect(b.status === 'restored' && b.state.drafts).toEqual({
      r1: 'from tab b',
    })

    clearDocumentDraft(storage, tabA)
    expect(readDocumentDraft(storage, tabA, 'ver_1')).toEqual({
      status: 'empty',
    })
    expect(readDocumentDraft(storage, tabB, 'ver_1').status).toBe('restored')
  })

  it('reports a refused write instead of throwing', () => {
    const storage = new MapStorage()
    storage.failWrites = true
    expect(
      writeDocumentDraft(storage, scope, {
        baseVersionId: 'ver_1',
        state: stateWithText('hello'),
        held: [],
      }),
    ).toBe(false)
  })

  it('clears every draft on sign-out and leaves unrelated keys alone', () => {
    const storage = new MapStorage()
    writeDocumentDraft(storage, scope, {
      baseVersionId: 'ver_1',
      state: stateWithText('a'),
      held: [],
    })
    writeDocumentDraft(
      storage,
      { ...scope, userId: 'usr_2', tabId: 'tab_2' },
      { baseVersionId: 'ver_1', state: stateWithText('b'), held: [] },
    )
    storage.setItem('obiter.something-else', 'keep')

    clearAllDocumentDrafts(storage)

    expect([...storage.entries.keys()]).toEqual(['obiter.something-else'])
  })

  it('clears browser drafts on sign-out', () => {
    rememberDocumentDraftUser('usr_1')
    window.localStorage.setItem(documentDraftKey(scope), 'a draft')
    window.localStorage.setItem(
      documentDraftKey({ ...scope, userId: 'usr_2', tabId: 'tab_2' }),
      'other user',
    )
    window.localStorage.setItem('obiter.something-else', 'keep')

    clearStoredDocumentDrafts()

    expect(window.localStorage.getItem(documentDraftKey(scope))).toBeNull()
    expect(
      window.localStorage.getItem(
        documentDraftKey({ ...scope, userId: 'usr_2', tabId: 'tab_2' }),
      ),
    ).toBe('other user')
    expect(window.localStorage.getItem('obiter.something-else')).toBe('keep')
    rememberDocumentDraftUser(null)
  })

  it('does not wipe every account when no user is remembered', () => {
    rememberDocumentDraftUser(null)
    window.localStorage.setItem(documentDraftKey(scope), 'a draft')
    clearStoredDocumentDrafts()
    expect(window.localStorage.getItem(documentDraftKey(scope))).toBe('a draft')
  })
})
