import { describe, expect, it } from 'bun:test'
import type {
  DocumentModelWire,
  DocumentParagraphWire,
  DocumentTextRunWire,
} from '@obiter/contracts'

import { checkCrossReferences } from './document-cross-reference-check'

function run(
  id: string,
  text: string,
  fragments: string[] = [],
): DocumentTextRunWire {
  return { id, text, preservedXmlFragments: fragments }
}

function paragraph(
  id: string,
  runs: DocumentTextRunWire[],
  fragments: string[] = [],
): DocumentParagraphWire {
  return { id, runs, preservedXmlFragments: fragments }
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

const FIELD_BEGIN = '<w:fldChar w:fldCharType="begin"/>'
const FIELD_SEPARATE = '<w:fldChar w:fldCharType="separate"/>'
const FIELD_END = '<w:fldChar w:fldCharType="end"/>'
const INSTR = '<w:instrText xml:space="preserve"> REF Target1 </w:instrText>'

function fieldParagraph(id: string, resultText: string) {
  return paragraph(id, [
    run(`${id}-r1`, '', [FIELD_BEGIN, INSTR]),
    run(`${id}-r2`, resultText, [FIELD_SEPARATE]),
    run(`${id}-r3`, '', [FIELD_END]),
  ])
}

describe('checkCrossReferences', () => {
  it('flags a reference to a bookmark that does not exist', () => {
    const check = checkCrossReferences(
      model(fieldParagraph('p1', 'Clause 2.1')),
      [],
      new Set(),
      {},
      {},
    )
    expect(check.findings).toEqual([
      expect.objectContaining({
        paragraphId: 'p1',
        severity: 'issue',
        message: expect.stringContaining('not a bookmark'),
      }),
    ])
  })
})
