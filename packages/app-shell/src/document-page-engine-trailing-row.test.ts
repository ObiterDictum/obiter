import '@obiter/test-dom'
import { describe, expect, it } from 'bun:test'
import type {
  DocumentModelWire,
  DocumentParagraphWire,
} from '@obiter/contracts'
import { layoutDocument } from './document-page-engine'
import { wrapLines } from './document-page-flow'

const SHORT_PAGE =
  '<w:sectPr><w:pgSz w:w="11906" w:h="4000"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr>'
const NO_WIDOW = '<w:pPr><w:widowControl w:val="0"/></w:pPr>'

function breakParagraph(id: string, breaks: number): DocumentParagraphWire {
  return {
    id,
    runs: [
      {
        id: `${id}-r`,
        text: 'line\n'.repeat(breaks),
        preservedXmlFragments: [],
      },
    ],
    preservedXmlFragments: [NO_WIDOW],
  }
}

function modelOf(
  paragraphs: DocumentParagraphWire[],
  sectPr?: string,
): DocumentModelWire {
  return {
    version: 1,
    stories: [
      {
        partName: 'word/document.xml',
        kind: 'document',
        paragraphs,
        preservedXmlFragments: sectPr ? [sectPr] : [],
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

describe('layoutDocument trailing-row pagination', () => {
  it('draws the browser row list across a page split, with no row lost or repeated', () => {
    const text = 'line\n'.repeat(30)
    const model = modelOf([breakParagraph('p1', 30)], SHORT_PAGE)
    const pages = layoutDocument(model)
    expect(pages.length).toBeGreaterThan(1)
    const drawn = pages
      .flatMap((page) => page.blocks)
      .flatMap((block) => {
        if (block.type !== 'paragraph') return []
        const from = block.from ?? 0
        return wrapLines(
          text.slice(from, block.to),
          16,
          block.wrapWidthPx ?? 1,
        ).map((line) => ({ from: from + line.from, to: from + line.to }))
      })
    expect(drawn.length).toBe(text.split('\n').length)
    const covered = Array.from({ length: text.length }, () => 0)
    for (const row of drawn) {
      for (let index = row.from; index < row.to; index += 1) {
        covered[index] = (covered[index] ?? 0) + 1
      }
    }
    for (let index = 0; index < text.length; index += 1) {
      expect(covered[index]).toBe(text[index] === '\n' ? 0 : 1)
    }
  })
})
