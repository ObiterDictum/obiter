import '@obiter/test-dom'
import { describe, expect, it } from 'bun:test'
import type {
  DocumentModelWire,
  DocumentParagraphWire,
} from '@obiter/contracts'

import { paragraphPlainText } from './document-model-text'
import { withStructuralDrafts } from './document-structure-fold'
import { type StructuralDraft } from './document-structural-drafts'
import { bodyStory } from './document-wire-test-support'

const toaDraft = (
  id: string,
  paragraphId: string,
  offset: number,
): StructuralDraft => ({
  id,
  kind: 'table-of-authorities',
  paragraphId,
  offset,
})

function paragraph(
  id: string,
  text = 'text',
  styleId?: string,
): DocumentParagraphWire {
  return {
    id,
    ...(styleId ? { styleId } : {}),
    runs: text ? [{ id: `${id}-r`, text, preservedXmlFragments: [] }] : [],
    preservedXmlFragments: [],
  }
}

function model(paragraphs: DocumentParagraphWire[]): DocumentModelWire {
  return {
    version: 1,
    stories: [bodyStory(paragraphs)],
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

function story(document: DocumentModelWire) {
  return document.stories[0]
}

describe('withStructuralDrafts table of authorities', () => {
  it('splices the field wires, the mark runs and the citing bookmark', () => {
    const base = model([
      paragraph('c1', 'In [2020] UKSC 1 the court held.'),
      paragraph('p2', 'AlphaBeta'),
    ])
    const folded = withStructuralDrafts(base, [toaDraft('s1', 'p2', 5)])
    const paragraphs = story(folded)?.paragraphs ?? []

    expect(paragraphs.map((item) => paragraphPlainText(item))).toEqual([
      'In [2020] UKSC 1 the court held.',
      'Alpha',
      'Table of Cases',
      '[2020] UKSC 1',
      'Beta',
    ])

    const citing = paragraphs[0]
    expect(
      citing?.runs.some((run) =>
        run.preservedXmlFragments.some((fragment) =>
          fragment.includes(' TA \\l "[2020] UKSC 1"'),
        ),
      ),
    ).toBe(true)
    expect(
      citing?.preservedXmlFragments.some((fragment) =>
        fragment.includes('w:name="_ToA1"'),
      ),
    ).toBe(true)

    const heading = paragraphs[2]
    expect(heading?.styleId).toBe('TOAHeading')
    expect(
      heading?.runs.some((run) =>
        run.preservedXmlFragments.some((fragment) =>
          fragment.includes(' TOA '),
        ),
      ),
    ).toBe(true)
    const entry = paragraphs[3]
    expect(entry?.styleId).toBe('TableofAuthorities')
    expect(
      entry?.runs.some((run) =>
        run.preservedXmlFragments.some((fragment) =>
          fragment.includes('PAGEREF _ToA1'),
        ),
      ),
    ).toBe(true)
    const tail = paragraphs[4]
    expect(tail?.runs[0]?.preservedXmlFragments).toEqual([
      '<w:fldChar w:fldCharType="end"/>',
    ])
    expect(tail?.runs[1]?.text).toBe('Beta')
  })
})
