import { describe, expect, it } from 'bun:test'
import type {
  DocumentModelWire,
  DocumentParagraphWire,
} from '@obiter/contracts'

import { checkDefinedTerms } from './document-defined-terms'
import { partitionDraftState } from './document-save-partition'
import { emptyDraftState } from './document-save-plan'
import type { StructuralDraft } from './document-structural-drafts'

function paragraph(
  id: string,
  text: string,
  fragments: string[] = [],
): DocumentParagraphWire {
  return {
    id,
    runs: [{ id: `${id}-r1`, text, preservedXmlFragments: [] }],
    preservedXmlFragments: fragments,
  }
}

function model(...paragraphs: DocumentParagraphWire[]): DocumentModelWire {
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

const noDrafts = {
  drafts: {},
  extraRuns: {},
}

function mark(id: number, name: string) {
  return [
    `<w:bookmarkStart w:id="${String(id)}" w:name="${name}"/>`,
    `<w:bookmarkEnd w:id="${String(id)}"/>`,
  ]
}

describe('checkDefinedTerms', () => {
  it('flags a duplicate definition and use before the defining paragraph', () => {
    const check = checkDefinedTerms(
      model(
        paragraph('p1', 'The Supplier provides the Services.'),
        paragraph(
          'p2',
          '"Supplier" means the first company.',
          mark(1, '_Def_supplier'),
        ),
        paragraph(
          'p3',
          'and "Supplier" also means the second company.',
          mark(2, '_Def_supplier'),
        ),
      ),
      [],
      [],
      new Set(),
      noDrafts.drafts,
      noDrafts.extraRuns,
    )
    expect(check.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: 'issue',
          message: expect.stringContaining('marked 2 times'),
        }),
        expect.objectContaining({
          paragraphId: 'p1',
          severity: 'review',
          message: expect.stringContaining('used before'),
        }),
      ]),
    )
  })

  it('blocks the save when text under the range no longer reads the term', () => {
    const draft: StructuralDraft = {
      id: 'd1',
      kind: 'defined-term',
      paragraphId: 'p1',
      from: 4,
      to: 15,
      marked: 'Hourly Rate',
    }
    const partition = partitionDraftState(
      model(paragraph('p1', 'The Hourly Rate applies.')),
      {
        ...emptyDraftState(),
        drafts: { 'p1-r1': 'See the Hourly Rate applies.' },
        structures: [draft],
      },
    )
    expect(partition.keep.structures).toEqual([])
    expect(partition.blocked.map((item) => item.slot.kind)).toEqual([
      'structure',
    ])
    expect(partition.blocked[0]?.reason).toBe(
      'The text under this defined-term mark changed since it was marked.',
    )
  })
})
