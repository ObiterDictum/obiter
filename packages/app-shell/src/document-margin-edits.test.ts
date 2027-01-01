import { describe, expect, it } from 'bun:test'
import type { DocumentModelWire } from '@obiter/contracts'
import { collectEditOperations } from './document-edits'

function paragraph(id: string, text: string) {
  return {
    id,
    runs: [{ id: `${id}-r`, text, preservedXmlFragments: [] as string[] }],
    preservedXmlFragments: [] as string[],
  }
}

const model: DocumentModelWire = {
  version: 1,
  stories: [
    {
      partName: 'word/document.xml',
      kind: 'document',
      paragraphs: [paragraph('p1', 'Body text'), paragraph('p2', 'Second')],
      preservedXmlFragments: [],
      fields: [],
      unanchoredFieldParagraphIds: [],
    },
    {
      partName: 'word/header1.xml',
      kind: 'header',
      paragraphs: [paragraph('h1', 'Running head')],
      preservedXmlFragments: [],
      fields: [],
      unanchoredFieldParagraphIds: [],
    },
    {
      partName: 'word/footer1.xml',
      kind: 'footer',
      paragraphs: [paragraph('f1', 'Page footer'), paragraph('f2', 'More')],
      preservedXmlFragments: [],
      fields: [],
      unanchoredFieldParagraphIds: [],
    },
    {
      partName: 'word/footnotes.xml',
      kind: 'footnotes',
      paragraphs: [paragraph('n1', 'A note')],
      preservedXmlFragments: [],
      fields: [],
      unanchoredFieldParagraphIds: [],
    },
    {
      partName: 'word/endnotes.xml',
      kind: 'endnotes',
      paragraphs: [paragraph('e1', 'An endnote')],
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

describe('margin text edits in the save plan', () => {
  it('collects run edits from header and footer stories', () => {
    expect(
      collectEditOperations(
        model,
        { 'h1-r': 'New head', 'f1-r': 'New foot' },
        [],
        [],
      ),
    ).toEqual([
      { type: 'replace_run_text', runId: 'h1-r', text: 'New head' },
      { type: 'replace_run_text', runId: 'f1-r', text: 'New foot' },
    ])
  })

  it('anchors a pending insert in its own story', () => {
    expect(
      collectEditOperations(
        model,
        {},
        [{ clientId: 'insert-1', afterParagraphId: 'h1', text: 'Added' }],
        [],
      ),
    ).toEqual([
      {
        type: 'insert_paragraph_after',
        paragraphId: 'h1',
        intentId: 'insert-1',
        text: 'Added',
      },
    ])
  })
})
