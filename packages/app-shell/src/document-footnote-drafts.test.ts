import '@obiter/test-dom'
import { describe, expect, it } from 'bun:test'
import { act, renderHook } from '@testing-library/react'
import { useWorkspaceDraftHistory } from './document-editor-history'
import { createWorkspaceDraftEdits } from './components/document-workspace/workspace-draft-edits'
import type {
  DocumentModelWire,
  DocumentParagraphWire,
  DocumentStoryWire,
} from '@obiter/contracts'
import { documentStory } from './document-model-text'
import { documentNotes, runNoteRefs } from './document-page-notes'
import {
  emptyDraftState,
  planDocumentSave,
  type DraftState,
} from './document-save-plan'
import {
  footnoteNoteParagraphId,
  structuralEditOperations,
  type StructuralDraft,
  type StructuralFootnoteDraft,
} from './document-structural-drafts'
import { withStructuralDrafts } from './document-structure-fold'
import { followFootnoteEdits } from './document-footnote-fold'
import {
  applyWordEdit,
  blockText,
  emptyEditorState,
  type EditorState,
} from './document-word-edits'
import { bodyStory } from './document-wire-test-support'

const footnoteDraft = (
  id: string,
  paragraphId: string,
  offset: number,
): StructuralFootnoteDraft => ({
  id,
  kind: 'footnote',
  paragraphId,
  offset,
})

function paragraph(
  id: string,
  text = 'text',
  fragments: string[] = [],
): DocumentParagraphWire {
  return {
    id,
    runs: [
      {
        id: `${id}-r`,
        text,
        preservedXmlFragments: [] as string[],
      },
    ],
    preservedXmlFragments: fragments,
  }
}

function model(stories: DocumentStoryWire[]): DocumentModelWire {
  return {
    version: 1,
    stories,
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

function footnotesStory(): DocumentStoryWire {
  return {
    partName: 'word/footnotes.xml',
    kind: 'footnotes',
    paragraphs: [
      paragraph('sep', ''),
      paragraph('n2a', 'First half'),
      paragraph('n2b', 'Second half'),
    ],
    preservedXmlFragments: [
      '<w:footnote w:type="separator" w:id="-1"><w:p w14:paraId="S"/></w:footnote>',
      '<w:footnote w:id="2"><w:p w14:paraId="A"/><w:p w14:paraId="B"/></w:footnote>',
    ],
    fields: [],
    unanchoredFieldParagraphIds: [],
  }
}

describe('folded footnote drafts', () => {
  it('appends the pending entry to a footnotes story the model carries', () => {
    const existing = footnotesStory()
    const base = model([bodyStory([paragraph('p1', 'text')]), existing])
    const folded = withStructuralDrafts(base, [footnoteDraft('s1', 'p1', 2)])
    const story = folded.stories.find((item) => item.kind === 'footnotes')
    expect(story?.paragraphs.map((item) => item.id)).toEqual([
      'sep',
      'n2a',
      'n2b',
      's1:note',
    ])
    expect(story?.preservedXmlFragments).toHaveLength(3)
  })

  it('allocates the pending note id above every stored id', () => {
    const base = model([bodyStory([paragraph('p1', 'text')]), footnotesStory()])
    const folded = withStructuralDrafts(base, [
      footnoteDraft('s1', 'p1', 0),
      footnoteDraft('s2', 'p1', 4),
    ])
    const body = documentStory(folded)
    const refs = body?.paragraphs[0]?.runs.flatMap((run) =>
      runNoteRefs(run.preservedXmlFragments.join(''), run.id),
    )
    expect(refs?.map((ref) => ref.noteId)).toEqual(['3', '4'])
  })
})

describe('pending note text', () => {
  it('emits the typed note text as the insert_footnote payload', () => {
    const draft = footnoteDraft('s1', 'p1', 2)
    const noteId = footnoteNoteParagraphId(draft)
    const operations = structuralEditOperations(
      [draft],
      new Set(),
      {},
      {
        [noteId]: [
          { id: `${noteId}-e`, text: 'The note', preservedXmlFragments: [] },
        ],
      },
    )
    expect(operations).toEqual([
      {
        type: 'insert_footnote',
        paragraphId: 'p1',
        offset: 2,
        text: 'The note',
      },
    ])
  })
})

describe('footnote save partitioning', () => {
  it('covers the structure and its deferred note text together', () => {
    const draft = footnoteDraft('s1', 'p1', 2)
    const noteId = footnoteNoteParagraphId(draft)
    const state = {
      ...emptyDraftState(),
      structures: [draft as StructuralDraft],
      extraRuns: {
        [noteId]: [
          { id: `${noteId}-e`, text: 'A note', preservedXmlFragments: [] },
        ],
      },
    }
    const base = model([bodyStory([paragraph('p1', 'text')])])
    const plan = planDocumentSave(base, state)
    expect(plan.blocked).toEqual([])
    expect(plan.operations).toEqual([
      {
        type: 'insert_footnote',
        paragraphId: 'p1',
        offset: 2,
        text: 'A note',
      },
    ])
    expect(plan.covered.map((slot) => slot.kind)).toEqual([
      'structure',
      'extra-runs',
    ])
  })
})

describe('footnotes following text edits', () => {
  const stored = (): DocumentModelWire =>
    model([
      bodyStory([
        {
          id: 'p1',
          runs: [
            { id: 'a', text: 'agreed terms', preservedXmlFragments: [] },
            {
              id: 'ref',
              text: '',
              preservedXmlFragments: [
                '<w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr>',
                '<w:footnoteReference w:id="1"/>',
              ],
            },
            { id: 'b', text: ' on the date', preservedXmlFragments: [] },
          ],
          preservedXmlFragments: [],
        },
      ]),
    ])
  const edit = (
    base: DocumentModelWire,
    state: EditorState,
    from: number,
    to: number,
    insert = '',
  ) => {
    const result = applyWordEdit(
      base,
      state,
      { type: 'replace', paragraphId: 'p1', offset: from, from, to, insert },
      'new',
    )
    if (!result) throw new Error('edit refused')
    return result
  }
  const ids = () => {
    let next = 0
    return () => `removal-${String((next += 1))}`
  }

  it('moves a pending footnote with text typed before it', () => {
    const base = model([bodyStory([paragraph('p1', 'Hello world')])])
    const pending = [footnoteDraft('s1', 'p1', 5)]
    const before = emptyEditorState()
    const after = edit(base, before, 0, 0, 'Oh, ')
    const next = followFootnoteEdits(base, before, after, pending, ids())
    expect(next.structures).toEqual([footnoteDraft('s1', 'p1', 9)])
  })

  it('keeps a pending footnote in place when text is typed right after it', () => {
    const base = model([bodyStory([paragraph('p1', 'Hello world')])])
    const pending = [footnoteDraft('s1', 'p1', 5)]
    const before = emptyEditorState()
    const after = edit(base, before, 5, 5, '!')
    expect(
      followFootnoteEdits(base, before, after, pending, ids()).structures,
    ).toEqual(pending)
  })

  it('follows the caret, not the first repeated letter, when a letter goes', () => {
    const base = model([bodyStory([paragraph('p1', 'aaa')])])
    const pending = [footnoteDraft('s1', 'p1', 2)]
    const before = emptyEditorState()
    const after = edit(base, before, 0, 1)
    expect(
      followFootnoteEdits(base, before, after, pending, ids()).structures,
    ).toEqual([footnoteDraft('s1', 'p1', 1)])
  })

  it('drops a pending footnote and its note text when a deletion spans it', () => {
    const base = model([bodyStory([paragraph('p1', 'Hello world')])])
    const pending = [
      footnoteDraft('s1', 'p1', 5),
      footnoteDraft('s2', 'p1', 11),
    ]
    const before: EditorState = {
      ...emptyEditorState(),
      extraRuns: {
        [footnoteNoteParagraphId({ id: 's1' })]: [
          { id: 'n1', text: 'Gone', preservedXmlFragments: [] },
        ],
      },
    }
    const after = edit(base, before, 3, 8)
    const next = followFootnoteEdits(base, before, after, pending, ids())
    expect(next.structures).toEqual([footnoteDraft('s2', 'p1', 6)])
    expect(next.extraRuns).toEqual({})
  })

  it('marks a stored footnote for deletion when the deleted range spans its reference', () => {
    const base = stored()
    const before = emptyEditorState()
    const after = edit(base, before, 7, 15)
    const next = followFootnoteEdits(base, before, after, [], ids())
    expect(next.structures).toEqual([
      {
        id: 'removal-1',
        kind: 'footnote-removal',
        paragraphId: 'p1',
        runId: 'ref',
      },
    ])
    expect(documentNotes(withStructuralDrafts(base, next.structures))).toEqual(
      [],
    )
  })

  it('keeps a stored footnote when only the word before its reference is deleted', () => {
    const base = stored()
    const before = emptyEditorState()
    const after = edit(base, before, 7, 12)
    expect(
      followFootnoteEdits(base, before, after, [], ids()).structures,
    ).toEqual([])
  })

  for (const [action, label] of [
    ['type', 'typing'],
    ['paste', 'pasting'],
    ['paste-lines', 'pasting multiple lines'],
    ['same-text', 'typing identical text'],
    ['range', 'replacing a document range'],
  ] as const) {
    for (const position of ['paragraph-final', 'mid-paragraph'] as const) {
      it(`${label} over a selection covering a ${position} reference removes its note and one Undo restores text and note`, () => {
        const base = stored()
        if (position === 'paragraph-final') {
          const runs = base.stories[0]?.paragraphs[0]?.runs
          runs?.pop()
        }
        base.stories.push({
          partName: 'word/footnotes.xml',
          kind: 'footnotes',
          paragraphs: [
            paragraph('n1', 'Selected note'),
            paragraph('n2', 'Kept note'),
          ],
          preservedXmlFragments: [
            '<w:footnote w:id="1"><w:p/></w:footnote>',
            '<w:footnote w:id="2"><w:p/></w:footnote>',
          ],
          fields: [],
          unanchoredFieldParagraphIds: [],
        })
        base.stories[0]?.paragraphs.push({
          id: 'p2',
          runs: [
            { id: 'c', text: 'Later', preservedXmlFragments: [] },
            {
              id: 'ref2',
              text: '',
              preservedXmlFragments: ['<w:footnoteReference w:id="2"/>'],
            },
          ],
          preservedXmlFragments: [],
        })
        let state = emptyDraftState()
        const before = structuredClone(state)
        const originalText = blockText(base, state, 'p1')
        const { result } = renderHook(() => useWorkspaceDraftHistory())
        const edits = createWorkspaceDraftEdits({
          getModel: () => base,
          getState: () => state,
          setState: (update) => {
            state = update(state)
          },
          checkpoint: (edit) => result.current.record(state, edit),
        })
        const to = position === 'paragraph-final' ? 12 : 15
        const replacement =
          action === 'same-text'
            ? originalText.slice(7, to)
            : action === 'paste-lines'
              ? 'pasted\ntext'
              : 'new'
        act(() => {
          if (action === 'type' || action === 'same-text') {
            expect(
              edits.handleWordEdit(base, {
                type: 'replace',
                paragraphId: 'p1',
                offset: 7,
                from: 7,
                to,
                insert: replacement,
              })?.status,
            ).toBe('applied')
          } else if (action === 'range') {
            expect(
              edits.replaceDocumentRange(
                base,
                { paragraphId: 'p1', offset: 7 },
                { paragraphId: 'p1', offset: to },
                replacement,
              ),
            ).not.toBeNull()
          } else {
            expect(
              edits.paste(
                base,
                {
                  kind: 'range',
                  from: { paragraphId: 'p1', offset: 7 },
                  to: { paragraphId: 'p1', offset: to },
                },
                replacement,
              )?.status,
            ).toBe('applied')
          }
        })
        expect(
          Object.values(state.extraRuns)
            .flat()
            .some((run) => run.id === 'ref'),
        ).toBe(false)
        expect(
          state.inserts
            .flatMap((insert) => insert.runs ?? [])
            .some((run) => run.id === 'ref'),
        ).toBe(false)
        expect(state.structures).toEqual([
          {
            id: expect.any(String),
            kind: 'footnote-removal',
            paragraphId: 'p1',
            runId: 'ref',
          },
        ])
        expect(blockText(base, state, 'p1')).toBe(
          originalText.slice(0, 7) +
            replacement.split('\n')[0] +
            (action === 'paste-lines' ? '' : originalText.slice(to)),
        )
        expect(
          documentNotes(withStructuralDrafts(base, state.structures)).map(
            (note) => [note.paragraphs[0]?.runs[0]?.text, note.mark],
          ),
        ).toEqual([['Kept note', '1']])
        act(() => {
          const restored = result.current.stepBack(state)
          if (!restored) throw new Error('Undo unavailable')
          state = restored
        })
        expect(state).toEqual(before)
        expect(blockText(base, state, 'p1')).toBe(originalText)
        expect(
          documentNotes(withStructuralDrafts(base, state.structures)).map(
            (note) => [note.paragraphs[0]?.runs[0]?.text, note.mark],
          ),
        ).toEqual([
          ['Selected note', '1'],
          ['Kept note', '2'],
        ])
        expect(result.current.canUndo).toBe(false)
      })
    }
  }

  for (const action of ['type', 'paste'] as const) {
    it(`${action} over a pending paragraph-final note drops its draft and text until one Undo restores them`, () => {
      const base = model([bodyStory([paragraph('p1', 'Hello world')])])
      const noteId = footnoteNoteParagraphId({ id: 's1' })
      let state: DraftState = {
        ...emptyDraftState(),
        structures: [footnoteDraft('s1', 'p1', 11)],
        extraRuns: { [noteId]: paragraph('note', 'Pending note').runs },
      }
      const before = structuredClone(state)
      const { result } = renderHook(() => useWorkspaceDraftHistory())
      const edits = createWorkspaceDraftEdits({
        getModel: () => base,
        getState: () => state,
        setState: (update) => {
          state = update(state)
        },
        checkpoint: (edit) => result.current.record(state, edit),
      })
      act(() => {
        if (action === 'type') {
          edits.handleWordEdit(base, {
            type: 'replace',
            paragraphId: 'p1',
            offset: 6,
            from: 6,
            to: 11,
            insert: 'new',
          })
        } else {
          edits.paste(
            base,
            {
              kind: 'range',
              from: { paragraphId: 'p1', offset: 6 },
              to: { paragraphId: 'p1', offset: 11 },
            },
            'new',
          )
        }
      })
      expect(state.structures).toEqual([])
      expect(state.extraRuns[noteId]).toBeUndefined()
      expect(blockText(base, state, 'p1')).toBe('Hello new')
      act(() => {
        const restored = result.current.stepBack(state)
        if (!restored) throw new Error('Undo unavailable')
        state = restored
      })
      expect(state).toEqual(before)
      expect(blockText(base, state, 'p1')).toBe('Hello world')
      expect(result.current.canUndo).toBe(false)
    })
  }

  for (const type of ['deleteBackward', 'deleteForward'] as const) {
    for (const join of [false, true]) {
      it(`collapsed ${type} ${join ? 'joining paragraphs' : 'beside a reference'} keeps the footnote`, () => {
        const base = stored()
        if (join) {
          base.stories[0]?.paragraphs[0]?.runs.pop()
          base.stories[0]?.paragraphs.push(paragraph('p2', 'Next'))
        }
        let state = emptyDraftState()
        const edits = createWorkspaceDraftEdits({
          getModel: () => base,
          getState: () => state,
          setState: (update) => {
            state = update(state)
          },
          checkpoint: () => {},
        })
        expect(
          edits.handleWordEdit(base, {
            type,
            paragraphId: join && type === 'deleteBackward' ? 'p2' : 'p1',
            offset: join && type === 'deleteBackward' ? 0 : 12,
          })?.status,
        ).toBe('applied')
        expect(state.structures).toEqual([])
        expect(state.deletedParagraphIds).toEqual(join ? ['p2'] : [])
      })
    }
  }

  it('keeps a footnote ending its paragraph when the last character is backspaced', () => {
    const base = model([bodyStory([paragraph('p1', 'Hello world')])])
    const pending = [footnoteDraft('s1', 'p1', 11)]
    const before = emptyEditorState()
    const backspaced = edit(base, before, 10, 11)
    expect(
      followFootnoteEdits(base, before, backspaced, pending, ids()).structures,
    ).toEqual([footnoteDraft('s1', 'p1', 10)])
  })

  it('numbers the remaining notes from one after a middle note goes', () => {
    const base = model([
      bodyStory([
        {
          id: 'p1',
          runs: ['1', '2', '3'].flatMap((n) => [
            { id: `t${n}`, text: `Cite ${n}.`, preservedXmlFragments: [] },
            {
              id: `r${n}`,
              text: '',
              preservedXmlFragments: [`<w:footnoteReference w:id="${n}"/>`],
            },
          ]),
          preservedXmlFragments: [],
        },
      ]),
      {
        partName: 'word/footnotes.xml',
        kind: 'footnotes',
        paragraphs: ['1', '2', '3'].map((n) => paragraph(`n${n}`, `Note ${n}`)),
        preservedXmlFragments: ['1', '2', '3'].map(
          (n) => `<w:footnote w:id="${n}"><w:p/></w:footnote>`,
        ),
        fields: [],
        unanchoredFieldParagraphIds: [],
      },
    ])
    const before = emptyEditorState()
    const after = edit(base, before, 8, 15)
    const next = followFootnoteEdits(base, before, after, [], ids())
    const painted = withStructuralDrafts(
      base,
      next.structures,
      after.state.drafts,
    )
    expect(
      documentNotes(painted).map((note) => [note.paragraphs[0]?.id, note.mark]),
    ).toEqual([
      ['n1', '1'],
      ['n3', '2'],
    ])
  })
})
