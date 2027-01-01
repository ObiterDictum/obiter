import '@obiter/test-dom'
import { describe, expect, it } from 'bun:test'
import type {
  DocumentModelWire,
  DocumentParagraphWire,
} from '@obiter/contracts'

import { MapStorage, scope } from './document-draft-store-test-support'
import { readDocumentDraft, writeDocumentDraft } from './document-draft-store'
import { withStructuralDrafts } from './document-structure-fold'
import {
  type StructuralDraft,
  type StructuralImageDraft,
} from './document-structural-drafts'
import {
  clearableSlots,
  emptyDraftState,
  hasDraftState,
  planDocumentSave,
  removeDraftSlots,
  slotLabel,
  type DraftState,
  type DraftSlot,
} from './document-save-plan'
import { wireModel as model } from './document-wire-test-support'

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

const tableDraft = (id: string, paragraphId: string): StructuralDraft => ({
  id,
  kind: 'table',
  paragraphId,
  rows: 2,
  columns: 2,
})

const imageDraft = (
  id: string,
  paragraphId: string,
  offset: number,
): StructuralImageDraft => ({
  id,
  kind: 'image',
  paragraphId,
  offset,
  contentType: 'image/png',
  dataBase64: PNG_BASE64,
  widthPx: 48,
  heightPx: 32,
  name: 'Figure',
})

function paragraph(
  id: string,
  text = 'text',
  sourceParaId?: string,
): DocumentParagraphWire {
  return {
    id,
    ...(sourceParaId ? { sourceParaId } : {}),
    runs: text ? [{ id: `${id}-r`, text, preservedXmlFragments: [] }] : [],
    preservedXmlFragments: [],
  }
}

function requiredStory(document: DocumentModelWire, index = 0) {
  const story = document.stories[index]
  if (!story) throw new Error('Fixture story is missing.')
  return story
}

describe('withStructuralDrafts', () => {
  it('splices a picture inside a run whose text is being replaced', () => {
    const base = model([paragraph('p1', 'Hello world')])
    const drafts = { 'p1-r': 'Hello brave world' }
    const folded = withStructuralDrafts(
      base,
      [imageDraft('s1', 'p1', 6)],
      drafts,
    )
    const runs = requiredStory(folded).paragraphs[0]?.runs ?? []
    expect(runs.map((run) => run.text)).toEqual(['Hello ', '', 'brave world'])
    expect(runs[0]?.id).not.toBe('p1-r')
    expect(runs[2]?.id).not.toBe('p1-r')
    expect(
      runs[1]?.preservedXmlFragments.some((fragment) =>
        fragment.includes('<w:drawing'),
      ),
    ).toBe(true)
  })
})

describe('structural draft persistence', () => {
  it('round-trips through storage with older drafts defaulting empty', () => {
    const storage = new MapStorage()
    const state: DraftState = {
      ...emptyDraftState(),
      structures: [tableDraft('s1', 'p1'), imageDraft('s2', 'p1', 3)],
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
    expect(restored.state.structures).toEqual(state.structures)
  })

  it('drops only a malformed structure slot and keeps the text drafts', () => {
    const storage = new MapStorage()
    const state = {
      ...emptyDraftState(),
      drafts: { 'p1-r': 'typed text' },
      structures: [
        tableDraft('s1', 'p1'),
        { ...imageDraft('s2', 'p1', 3), heightPx: 12_000_000 },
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
    if (restored.status !== 'restored') throw new Error('expected restored')
    expect(restored.state.drafts).toEqual({ 'p1-r': 'typed text' })
    expect(restored.state.structures).toEqual([state.structures[0]])
  })
})

describe('structural save planning', () => {
  it('emits structure operations after paragraph work and before deletes', () => {
    const plan = planDocumentSave(model([paragraph('p1'), paragraph('p2')]), {
      ...emptyDraftState(),
      inserts: [{ clientId: 'i1', afterParagraphId: 'p1', text: 'New' }],
      structures: [tableDraft('s1', 'p1'), imageDraft('s2', 'p2', 1)],
      deletedParagraphIds: ['p2'],
    })
    const types = plan.operations.map((operation) => operation.type)
    expect(types).toEqual([
      'insert_paragraph_after',
      'insert_table',
      'delete_paragraph',
    ])
    expect(plan.blocked.map((item) => item.slot.kind)).toEqual(['structure'])
    expect(plan.covered.map((slot) => slot.kind)).toContain('structure')
  })

  it('names, counts, clears and splits structure slots', () => {
    const state: DraftState = {
      ...emptyDraftState(),
      structures: [tableDraft('s1', 'p1'), imageDraft('s2', 'p1', 2)],
    }
    expect(hasDraftState(state)).toBe(true)
    const slot: DraftSlot = {
      kind: 'structure',
      key: 'structure:s1',
      id: 's1',
      structureKind: 'table',
    }
    expect(slotLabel(slot)).toBe('a table')
    expect(clearableSlots([slot], state, state)).toEqual([slot])
    const remaining = removeDraftSlots(state, [slot])
    expect(remaining.structures.map((item) => item.id)).toEqual(['s2'])
  })
})
