import '@obiter/test-dom'
import { describe, expect, it } from 'bun:test'
import type {
  DocumentModelWire,
  DocumentParagraphWire,
  DocumentStoryWire,
} from '@obiter/contracts'
import { findInDocument, type FindHit } from './document-find'
import { pushWorkspaceDraft } from './document-editor-history'
import { emptyFormatDrafts } from './document-format-edits'
import type { LocalInsert } from './document-edits'
import type { EditorState, ExtraRuns } from './document-word-edits'

const state = (
  drafts: Record<string, string> = {},
  inserts: LocalInsert[] = [],
  deletedParagraphIds: string[] = [],
  extraRuns: ExtraRuns = {},
): EditorState => ({ drafts, inserts, deletedParagraphIds, extraRuns })

const paragraph = (id: string, text: string): DocumentParagraphWire => ({
  id,
  runs: [{ id: `${id}-r`, text, preservedXmlFragments: [] }],
  preservedXmlFragments: [],
})

const story = (paragraphs: DocumentParagraphWire[]): DocumentStoryWire => ({
  partName: 'word/document.xml',
  kind: 'document',
  paragraphs,
  preservedXmlFragments: [],
  fields: [],
  unanchoredFieldParagraphIds: [],
})

const model: DocumentModelWire = {
  version: 1,
  stories: [
    story([paragraph('p1', 'Hello world'), paragraph('p2', 'Hello again')]),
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

const ends = (hits: readonly FindHit[]) =>
  hits.map((hit) => [hit.from, hit.to] as const)

describe('find in document', () => {
  it('finds case-insensitive hits across paragraphs, drafts, and inserts', () => {
    expect(ends(findInDocument(model, state({}, [], [], {}), 'hello'))).toEqual(
      [
        [
          { paragraphId: 'p1', offset: 0 },
          { paragraphId: 'p1', offset: 5 },
        ],
        [
          { paragraphId: 'p2', offset: 0 },
          { paragraphId: 'p2', offset: 5 },
        ],
      ],
    )
    expect(
      ends(
        findInDocument(
          model,
          state({ 'p1-r': 'Changed World' }, [], [], {}),
          'world',
        ),
      ),
    ).toEqual([
      [
        { paragraphId: 'p1', offset: 8 },
        { paragraphId: 'p1', offset: 13 },
      ],
    ])
    expect(
      ends(
        findInDocument(
          model,
          state(
            {},
            [
              {
                clientId: 'ins1',
                afterParagraphId: 'p1',
                text: 'Hello insert',
              },
            ],
            [],
            {},
          ),
          'insert',
        ),
      ),
    ).toEqual([
      [
        { paragraphId: 'ins1', offset: 6 },
        { paragraphId: 'ins1', offset: 12 },
      ],
    ])
    expect(
      ends(findInDocument(model, state({}, [], ['p1'], {}), 'hello')),
    ).toEqual([
      [
        { paragraphId: 'p2', offset: 0 },
        { paragraphId: 'p2', offset: 5 },
      ],
    ])
    expect(findInDocument(model, state({}, [], [], {}), '')).toEqual([])
  })

  it('finds a folded Greek hit at its real UTF-16 offsets', () => {
    const greek: DocumentModelWire = {
      ...model,
      stories: [story([paragraph('p1', 'Η ΟΔΟΣ κλείνει')])],
    }
    expect(ends(findInDocument(greek, state({}, [], [], {}), 'οδος'))).toEqual([
      [
        { paragraphId: 'p1', offset: 2 },
        { paragraphId: 'p1', offset: 6 },
      ],
    ])
  })
})

describe('workspace draft history', () => {
  it('clones checkpoints so later mutation does not rewrite history', () => {
    const snapshot = {
      drafts: { r1: 'A' },
      inserts: [],
      deletedParagraphIds: [],
      extraRuns: {},
      format: emptyFormatDrafts,
      breaks: [],
      structures: [],
      trackedRejections: [],
    }
    const history = pushWorkspaceDraft([], snapshot)
    snapshot.drafts.r1 = 'mutated'
    expect(history[0]?.drafts).toEqual({ r1: 'A' })
  })
})
