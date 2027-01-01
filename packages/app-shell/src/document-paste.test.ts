import '@obiter/test-dom'
import { describe, expect, it } from 'bun:test'
import type {
  DocumentModelWire,
  DocumentParagraphWire,
} from '@obiter/contracts'
import { flowParagraphIds } from './document-edits'
import { applyPasteText } from './document-paste'
import { blockText, emptyEditorState } from './document-word-edits'
import { textParagraph as paragraph } from './document-wire-test-support'
import { storyTableCellIds } from './document-page-tables'
import { withStructuralDrafts } from './document-structure-fold'
import type { StructuralDraft } from './document-structural-drafts'

function model(...paragraphs: DocumentParagraphWire[]): DocumentModelWire {
  return {
    version: 1,
    stories: [
      {
        kind: 'document',
        partName: 'word/document.xml',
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

const doc = () => model(paragraph('p1', 'Alpha'), paragraph('p2', 'Bravo'))

describe('applyPasteText at a caret', () => {
  function pasteAtCaret(text: string) {
    const wire = doc()
    let next = 0
    const outcome = applyPasteText(
      wire,
      emptyEditorState(),
      { kind: 'caret', caret: { paragraphId: 'p1', offset: 2 } },
      text,
      () => `n${String((next += 1))}`,
    )
    if (outcome.status !== 'applied') throw new Error('expected a paste')
    const ids = flowParagraphIds(
      wire,
      outcome.state.inserts,
      outcome.state.deletedParagraphIds,
    )
    return {
      paragraphs: ids.map((id) => blockText(wire, outcome.state, id)),
      caret: outcome.caret,
    }
  }

  it('splits three lines into three paragraphs', () => {
    expect(pasteAtCaret('A\nB\nC')).toEqual({
      paragraphs: ['AlA', 'B', 'Cpha', 'Bravo'],
      caret: { paragraphId: 'n2', offset: 1 },
    })
  })
})

describe('applyPasteText over a selection', () => {
  function pasteOver(text: string) {
    const wire = doc()
    let next = 0
    const outcome = applyPasteText(
      wire,
      emptyEditorState(),
      {
        kind: 'range',
        from: { paragraphId: 'p1', offset: 2 },
        to: { paragraphId: 'p2', offset: 2 },
      },
      text,
      () => `n${String((next += 1))}`,
    )
    if (outcome.status !== 'applied') throw new Error('expected a paste')
    const ids = flowParagraphIds(
      wire,
      outcome.state.inserts,
      outcome.state.deletedParagraphIds,
    )
    return {
      paragraphs: ids.map((id) => blockText(wire, outcome.state, id)),
      caret: outcome.caret,
    }
  }

  it('splits a range paste into paragraphs, keeping the tail attached', () => {
    expect(pasteOver('X\nY')).toEqual({
      paragraphs: ['AlX', 'Yavo'],
      caret: { paragraphId: 'n1', offset: 1 },
    })
  })
})

describe('applyPasteText inside a table cell', () => {
  it('keeps each pasted line as a line break in a cell of an unsaved table', () => {
    const wire = model(paragraph('p1', 'Anchor'), paragraph('p2', 'After'))
    const structures: StructuralDraft[] = [
      { id: 's1', kind: 'table', paragraphId: 'p1', rows: 2, columns: 2 },
    ]
    const state = { ...emptyEditorState(), structures }
    const painted = withStructuralDrafts(wire, structures)
    const story = painted.stories[0]
    const cellIds = story ? [...storyTableCellIds(story)] : []
    const pendingId = cellIds.find((id) => id !== 'p1' && id !== 'p2')
    if (!pendingId) throw new Error('expected a pending cell paragraph')
    const outcome = applyPasteText(
      wire,
      state,
      { kind: 'caret', caret: { paragraphId: pendingId, offset: 0 } },
      'one\ntwo',
      () => 'n1',
    )
    if (outcome.status !== 'applied') throw new Error('expected a paste')
    expect(outcome.state.inserts).toEqual([])
    expect(blockText(wire, outcome.state, pendingId)).toBe('one\ntwo')
  })
})
