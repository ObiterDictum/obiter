import '@obiter/test-dom'
import { expect, it } from 'bun:test'
import { createSyntheticDocx, parseDocx } from '@scribo/ooxml'
import { layoutDocument } from './document-page-engine'

async function noteModel() {
  const { model } = await parseDocx(
    await createSyntheticDocx([
      'Claim',
      ...Array.from({ length: 30 }, () => 'Body'),
    ]),
  )
  const story = model.stories.find((item) => item.kind === 'document')
  const paragraph = story?.paragraphs[0]
  if (!story || !paragraph) throw new Error('Missing synthetic body')
  story.preservedXmlFragments = [
    '<w:sectPr><w:pgSz w:w="11906" w:h="4000"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr>',
  ]
  paragraph.runs.push({
    id: 'reference',
    text: '',
    preservedXmlFragments: ['<w:footnoteReference w:id="1"/>'],
  })
  model.stories.push({
    ...story,
    kind: 'footnotes',
    partName: 'word/footnotes.xml',
    paragraphs: [
      {
        id: 'note',
        runs: [
          { id: 'note-run', text: 'Short note', preservedXmlFragments: [] },
        ],
        preservedXmlFragments: [],
      },
    ],
    preservedXmlFragments: ['<w:footnote w:id="1"><w:p/></w:footnote>'],
  })
  return model
}

it('returns the latest note pages after eight unstable reservations instead of throwing', async () => {
  const model = await noteModel()
  let reads = 0
  const drafts = {
    get 'note-run'() {
      reads += 1
      return reads % 2 ? 'Short note' : 'Expanded note '.repeat(30)
    },
  }
  const pages = layoutDocument(model, drafts)
  expect(reads).toBe(8)
  expect(pages.length).toBeGreaterThan(0)
  expect(
    pages[0]?.footnotes?.blocks.some(
      (block) =>
        block.type === 'paragraph' &&
        block.paragraph.runs[0]?.text === 'Expanded note '.repeat(30),
    ),
  ).toBe(true)
})

it('preserves trailing note-only pages when reusing an unchanged reservation', async () => {
  const model = await noteModel()
  const drafts = { 'note-run': 'Long note '.repeat(400) }
  layoutDocument(model, drafts)
  expect(layoutDocument(model, drafts)).toEqual(
    layoutDocument(structuredClone(model), drafts),
  )
})
