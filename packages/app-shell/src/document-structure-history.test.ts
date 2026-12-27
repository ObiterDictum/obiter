import '@obiter/test-dom'
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import type {
  DocumentModelWire,
  DocumentParagraphWire,
} from '@obiter/contracts'

import { useWorkspaceDraftHistory } from './document-editor-history'
import { translateSnapshot } from './document-history-baseline'
import {
  footnoteNoteParagraphId,
  type StructuralDraft,
} from './document-structural-drafts'
import {
  emptyDraftState,
  type DraftSlot,
  type DraftState,
} from './document-save-plan'

const tableDraft = (id: string, paragraphId: string): StructuralDraft => ({
  id,
  kind: 'table',
  paragraphId,
  rows: 2,
  columns: 2,
})

const linkDraft = (id: string, paragraphId: string): StructuralDraft => ({
  id,
  kind: 'link',
  paragraphId,
  from: 0,
  to: 4,
  target: 'https://example.com',
})

const footnoteDraft = (id: string, paragraphId: string): StructuralDraft => ({
  id,
  kind: 'footnote',
  paragraphId,
  offset: 0,
})

const structureSlot = (draft: StructuralDraft): DraftSlot => ({
  kind: 'structure',
  key: `structure:${draft.id}`,
  id: draft.id,
  structureKind: draft.kind,
})

const structureBoundary = (draft: StructuralDraft) => ({
  covered: [structureSlot(draft)],
  sent: { ...emptyDraftState(), structures: [draft] },
  fromModel,
})

const paragraph = (id: string, text = 'text'): DocumentParagraphWire => ({
  id,
  runs: [{ id: `${id}-r`, text, preservedXmlFragments: [] }],
  preservedXmlFragments: [],
})

const model = (paragraphs: DocumentParagraphWire[]): DocumentModelWire => ({
  version: 1,
  stories: [
    {
      partName: 'word/document.xml',
      kind: 'document',
      paragraphs,
      preservedXmlFragments: [],
      fields: [],
      unanchoredFieldParagraphIds: [],
    },
  ],
  styles: [],
  numbering: [],
  relationships: [],
  preservedXmlFragments: [],
  changes: [],
  comments: [],
  trackRevisions: false,
  markings: {
    documentKind: null,
    draft: false,
    privileged: false,
    withoutPrejudice: false,
  },
})

const fromModel = model([paragraph('p1')])
const slot: DraftSlot = {
  kind: 'structure',
  key: 'structure:s1',
  id: 's1',
  structureKind: 'table',
}
const sent: DraftState = {
  ...emptyDraftState(),
  structures: [tableDraft('s1', 'p1')],
}

describe('translateSnapshot structure slots', () => {
  it('translates a snapshot holding the saved structure, keeping its text', () => {
    const snapshot: DraftState = {
      ...sent,
      drafts: { 'p1-r': 'typed elsewhere' },
    }
    const translated = translateSnapshot(snapshot, {
      covered: [slot],
      sent,
      fromModel,
    })
    expect(translated).not.toBeNull()
    expect(translated?.structures).toEqual([])
    expect(translated?.drafts).toEqual({ 'p1-r': 'typed elsewhere' })
  })

  it('translates a snapshot predating a saved table', () => {
    const translated = translateSnapshot(emptyDraftState(), {
      covered: [slot],
      sent,
      fromModel,
    })
    expect(translated).not.toBeNull()
    expect(translated?.structures).toEqual([])
  })

  it('still blocks a snapshot predating a saved link', () => {
    const link = linkDraft('s1', 'p1')
    expect(
      translateSnapshot(emptyDraftState(), structureBoundary(link)),
    ).toBeNull()
  })

  it('translates a snapshot predating a saved footnote', () => {
    const noteParagraph = footnoteNoteParagraphId({ id: 'fn1' })
    const footnote = footnoteDraft('fn1', 'p1')
    const footnoteSent: DraftState = {
      ...emptyDraftState(),
      structures: [footnote],
      extraRuns: {
        [noteParagraph]: [
          {
            id: `${noteParagraph}-e`,
            text: 'note text',
            preservedXmlFragments: [],
          },
        ],
      },
    }
    const translated = translateSnapshot(emptyDraftState(), {
      covered: [
        structureSlot(footnote),
        {
          kind: 'extra-runs',
          key: `extra:${noteParagraph}`,
          paragraphId: noteParagraph,
        },
      ],
      sent: footnoteSent,
      fromModel,
    })
    expect(translated).not.toBeNull()
    expect(translated?.structures).toEqual([])
  })
})

describe('history stacks across a structure save', () => {
  it('reports unsupported and keeps every snapshot, including unrelated history', () => {
    const { result } = renderHook(() => useWorkspaceDraftHistory())
    const link = linkDraft('s1', 'p1')
    const boundary = structureBoundary(link)
    const predating: DraftState = {
      ...emptyDraftState(),
      drafts: { 'p1-r': 'typed text' },
    }
    const holding: DraftState = {
      ...predating,
      structures: [link],
    }
    act(() => result.current.record(predating))
    act(() => result.current.record(holding))

    const outcome: { value: { translated: boolean } | undefined } = {
      value: undefined,
    }
    act(() => {
      outcome.value = result.current.translate((snapshot) =>
        translateSnapshot(snapshot, boundary),
      )
    })
    expect(outcome.value?.translated).toBe(false)

    const captured: { value: DraftState | null } = { value: null }
    act(() => {
      captured.value = result.current.stepBack(emptyDraftState())
    })
    expect(captured.value?.structures).toHaveLength(1)
    expect(captured.value?.drafts).toEqual({ 'p1-r': 'typed text' })
    act(() => {
      captured.value = result.current.stepBack(emptyDraftState())
    })
    expect(captured.value?.drafts).toEqual({ 'p1-r': 'typed text' })
    expect(result.current.canUndo).toBe(false)
  })

  it('still rewrites the stacks when every snapshot translates', () => {
    const { result } = renderHook(() => useWorkspaceDraftHistory())
    const boundary = { covered: [slot], sent, fromModel }
    const holding: DraftState = {
      ...emptyDraftState(),
      drafts: { 'p1-r': 'typed text' },
      structures: [tableDraft('s1', 'p1')],
    }
    act(() => result.current.record(holding))

    const outcome: { value: { translated: boolean } | undefined } = {
      value: undefined,
    }
    act(() => {
      outcome.value = result.current.translate((snapshot) =>
        translateSnapshot(snapshot, boundary),
      )
    })
    expect(outcome.value?.translated).toBe(true)

    const captured: { value: DraftState | null } = { value: null }
    act(() => {
      captured.value = result.current.stepBack(emptyDraftState())
    })
    expect(captured.value?.structures).toEqual([])
    expect(captured.value?.drafts).toEqual({ 'p1-r': 'typed text' })
  })
})
