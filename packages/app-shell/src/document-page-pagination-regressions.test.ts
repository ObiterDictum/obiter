import '@obiter/test-dom'
import { describe, expect, it } from 'bun:test'
import type {
  DocumentModelWire,
  DocumentParagraphWire,
} from '@obiter/contracts'
import { layoutDocument } from './document-page-engine'

const SHORT_PAGE =
  '<w:sectPr><w:pgSz w:w="11906" w:h="4000"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr>'
function paragraph(
  id: string,
  text: string,
  xml: string[] = [],
): DocumentParagraphWire {
  return {
    id,
    runs: [{ id: `${id}-r`, text, preservedXmlFragments: xml }],
    preservedXmlFragments: [],
  }
}
function modelOf(
  paragraphs: DocumentParagraphWire[],
  section = SHORT_PAGE,
): DocumentModelWire {
  return {
    version: 1,
    stories: [
      {
        partName: 'word/document.xml',
        kind: 'document',
        paragraphs,
        preservedXmlFragments: [section],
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
function withNote(paragraphs: DocumentParagraphWire[], text: string) {
  const model = modelOf(paragraphs)
  model.stories.push({
    partName: 'word/footnotes.xml',
    kind: 'footnotes',
    paragraphs: [paragraph('note', text)],
    preservedXmlFragments: ['<w:footnote w:id="1"><w:p/></w:footnote>'],
    fields: [],
    unanchoredFieldParagraphIds: [],
  })
  return model
}
const reference = () =>
  paragraph('ref', 'Claim', ['<w:footnoteReference w:id="1"/>'])

describe('page layout regressions', () => {
  it('splits tall tables between rows without losing rows or overlapping following text', () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({
      heightPx: 48,
      cells: [{ span: 1, paragraphIds: [`row${i}`] }],
    }))
    const paragraphs = rows.map((row) =>
      paragraph(row.cells[0]?.paragraphIds[0] ?? '', 'Cell'),
    )
    const pages = layoutDocument(
      modelOf([...paragraphs, paragraph('after', 'After')]),
      undefined,
      [],
      {},
      [
        {
          type: 'table',
          table: {
            bordered: true,
            rows,
            paragraphIds: paragraphs.map((p) => p.id),
          },
        },
        { type: 'paragraph', paragraph: paragraph('after', 'After') },
      ],
    )
    expect(pages.length).toBeGreaterThan(1)
    expect(
      pages.flatMap((page) =>
        page.blocks.flatMap((block) =>
          block.type === 'table' ? block.table.rows : [],
        ),
      ),
    ).toEqual(rows)
    for (const page of pages)
      expect(
        page.blocks.reduce(
          (sum, block) =>
            sum + (block.type === 'table' ? block.table.rows.length * 48 : 19),
          0,
        ),
      ).toBeLessThanOrEqual(page.frame.heightPx)
  })

  it('continues long footnotes onto later pages without losing text', () => {
    const text = 'note '.repeat(800)
    const pages = layoutDocument(
      withNote([reference(), paragraph('after', 'After')], text),
    )
    const fragments = pages
      .flatMap((page) => page.footnotes?.blocks ?? [])
      .flatMap((block) =>
        block.type === 'paragraph' ? [text.slice(block.from, block.to)] : [],
      )
    expect(fragments.join('')).toBe(text)
    expect(pages.filter((page) => page.footnotes).length).toBeGreaterThan(1)
    expect(pages.every((page) => page.frame.heightPx > 0)).toBe(true)
  })
})
