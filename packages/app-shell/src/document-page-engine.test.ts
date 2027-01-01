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

function modelWithParagraphs(
  count: number,
  text: string,
  sectPr?: string,
): DocumentModelWire {
  return modelOf(
    Array.from({ length: count }, (_, index) =>
      paragraph(`p${index + 1}`, text),
    ),
    sectPr,
  )
}

describe('layoutDocument', () => {
  it('paginates when body blocks exceed the content frame', () => {
    const pages = layoutDocument(
      modelWithParagraphs(
        80,
        'A short line of body text for pagination.',
        SHORT_PAGE,
      ),
    )
    expect(pages.length).toBeGreaterThan(1)
    const ids = pages.flatMap((page) =>
      page.blocks.flatMap((block) =>
        block.type === 'paragraph' ? [block.paragraph.id] : [],
      ),
    )
    expect(new Set(ids).size).toBe(80)
  })

  it('splits a long paragraph across pages', () => {
    const text = 'word '.repeat(400)
    const pages = layoutDocument(modelOf([paragraph('p1', text)], SHORT_PAGE))
    expect(pages.length).toBeGreaterThan(1)
    const slices = pages.flatMap((page) =>
      page.blocks.flatMap((block) =>
        block.type === 'paragraph' ? [block] : [],
      ),
    )
    expect(slices[0]?.from).toBe(0)
    expect(slices[0]?.continuation).toBe(false)
    expect(slices[1]?.continuation).toBe(true)
    expect(slices[slices.length - 1]?.to).toBe(text.length)
  })

  it('places a paragraph that holds only an inline picture on its page', () => {
    const picture =
      '<w:drawing><wp:inline><wp:extent cx="1828800" cy="914400"/><a:ext cx="1828800" cy="914400"/><pic:pic><a:blip r:embed="rId1"/></pic:pic></wp:inline></w:drawing>'
    const pages = layoutDocument(
      modelOf(
        [
          paragraph('before', 'Before the picture'),
          paragraph('picture', '', [picture]),
          paragraph('after', 'After the picture'),
        ],
        SHORT_PAGE,
      ),
    )
    expect(
      pages.flatMap((page) =>
        page.blocks.flatMap((block) =>
          block.type === 'paragraph' ? [block.paragraph.id] : [],
        ),
      ),
    ).toEqual(['before', 'picture', 'after'])
  })
})
