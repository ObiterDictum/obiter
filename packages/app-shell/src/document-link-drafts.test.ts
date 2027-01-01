import '@obiter/test-dom'
import { describe, expect, it } from 'bun:test'
import type { DocumentParagraphWire } from '@obiter/contracts'

import { MapStorage, scope } from './document-draft-store-test-support'
import { emptyFormatDrafts } from './document-format-types'
import { readDocumentDraft, writeDocumentDraft } from './document-draft-store'
import { documentStory } from './document-model-text'
import {
  documentStructureToolbar,
  storyTableCellIds,
} from './document-structure-toolbar'
import {
  type StructuralCrossReferenceDraft,
  type StructuralDraft,
  type StructuralLinkDraft,
} from './document-structural-drafts'
import { emptyDraftState, type DraftState } from './document-save-plan'
import { wireModel as model } from './document-wire-test-support'

function paragraph(id: string, text = 'text'): DocumentParagraphWire {
  return {
    id,
    runs: text ? [{ id: `${id}-r`, text, preservedXmlFragments: [] }] : [],
    preservedXmlFragments: [],
  }
}

const linkDraft = (
  id: string,
  paragraphId: string,
  target = 'https://example.com',
): StructuralLinkDraft => ({
  id,
  kind: 'link',
  paragraphId,
  from: 1,
  to: 4,
  target,
})

const crossReferenceDraft = (
  id: string,
  paragraphId: string,
  targetParagraphId: string,
): StructuralCrossReferenceDraft => ({
  id,
  kind: 'cross-reference',
  paragraphId,
  offset: 2,
  targetParagraphId,
})

describe('link and cross-reference drafts', () => {
  it('drops only a malformed link slot on restore, keeping its siblings', () => {
    const storage = new MapStorage()
    const state: DraftState = {
      ...emptyDraftState(),
      drafts: { 'p1-r': 'typed text' },
      structures: [
        linkDraft('s1', 'p1'),
        crossReferenceDraft('s2', 'p1', 'p2'),
        linkDraft('s3', 'p1', 'javascript:alert(1)'),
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
    expect(restored.state.structures).toEqual([
      state.structures[0],
      state.structures[1],
    ])
  })
})

describe('documentStructureToolbar links', () => {
  const toolbar = (
    overrides: Partial<Parameters<typeof documentStructureToolbar>[0]> = {},
  ) => {
    const structures: StructuralDraft[] = []
    const baseModel = model([paragraph('p1', 'Hello'), paragraph('p2')])
    const api = documentStructureToolbar({
      paragraphId: 'p1',
      model: baseModel,
      cellParagraphIds: storyTableCellIds(documentStory(baseModel)),
      offset: 2,
      selectionActive: true,
      selectionRange: { paragraphId: 'p1', from: 1, to: 4 },
      deletedParagraphIds: new Set<string>(),
      trackChanges: false,
      structures,
      drafts: {},
      extraRuns: {},
      format: emptyFormatDrafts,
      breaks: [],
      inserts: [],
      setStructures: (update) => {
        structures.push(...update([]))
      },
      toaFacts: {
        occurrences: [],
        entries: [],
        citingWires: [],
        fields: new Map(),
      },
      ...overrides,
    })
    return { api, structures }
  }

  it('refuses an unsafe address rather than drafting it', () => {
    const { api, structures } = toolbar()
    expect(api.insertLink('javascript:alert(1)')).toEqual({
      inserted: false,
      reason: 'Enter an http, https or mailto address.',
    })
    expect(structures).toEqual([])
  })
})
