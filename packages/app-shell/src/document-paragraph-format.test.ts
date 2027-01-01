import { describe, expect, it } from 'bun:test'
import type {
  DocumentModelWire,
  DocumentParagraphWire,
} from '@obiter/contracts'
import { emptyFormatDrafts } from './document-format-edits'
import {
  clearableSlots,
  emptyDraftState,
  planDocumentSave,
  splitDraftSlots,
  type DraftState,
} from './document-save-plan'

function paragraph(id: string, pPr: string): DocumentParagraphWire {
  return {
    id,
    runs: [{ id: `${id}-r`, text: 'text', preservedXmlFragments: [] }],
    preservedXmlFragments: [pPr],
  }
}

function modelWith(paragraphs: DocumentParagraphWire[]): DocumentModelWire {
  return {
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
  }
}

const plain = modelWith([paragraph('p1', '<w:pPr/>')])

describe('paragraph format save plan slot', () => {
  it('covers, fingerprints and clears the per-paragraph slot', () => {
    const state: DraftState = {
      ...emptyDraftState(),
      format: {
        ...emptyFormatDrafts,
        paragraphFormats: { p1: { alignment: 'center' } },
      },
    }
    const plan = planDocumentSave(plain, state)
    expect(plan.operations).toEqual([
      { type: 'set_paragraph_format', paragraphId: 'p1', alignment: 'center' },
    ])
    expect(plan.covered).toEqual([
      { kind: 'paragraph-format', key: 'pformat:p1', paragraphId: 'p1' },
    ])
    expect(plan.blocked).toEqual([])
    expect(clearableSlots(plan.covered, state, state)).toHaveLength(1)

    const edited: DraftState = {
      ...state,
      format: {
        ...state.format,
        paragraphFormats: { p1: { alignment: 'right' } },
      },
    }
    expect(clearableSlots(plan.covered, state, edited)).toEqual([])

    const { remaining, removed } = splitDraftSlots(state, plan.covered)
    expect(remaining.format.paragraphFormats).toEqual({})
    expect(removed.format.paragraphFormats).toEqual({
      p1: { alignment: 'center' },
    })
  })
})
