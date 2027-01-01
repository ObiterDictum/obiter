import { expect, it } from 'bun:test'
import { createBlankDocx, parseDocx, serialiseDocx } from '@scribo/ooxml'
import { inlineChanges } from '@scribo/core'
import { projectRangeEmphasis } from './document-format-paint'
import { effectiveParagraph } from './document-model-text'
import {
  buildPendingRedlines,
  pendingParagraphChanges,
} from './document-pending-redlines'
import { emptyDraftState } from './document-save-plan'

async function fixture(body: string) {
  const document = await parseDocx(await createBlankDocx())
  const part = document.sourceParts.get('word/document.xml')
  if (!part) throw new Error('Missing document part')
  part.originalPayload = new TextEncoder().encode(
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p>${body}</w:p><w:p><w:r><w:t>Anchor</w:t></w:r></w:p></w:body></w:document>`,
  )
  return parseDocx(await serialiseDocx(document))
}

it('paints a pending paragraph deletion in saved run order with each run formatting', async () => {
  const document = await fixture(
    '<w:r/><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">one </w:t></w:r><w:del w:id="1"><w:r><w:delText xml:space="preserve">earlier </w:delText></w:r></w:del><w:r><w:rPr><w:i/></w:rPr><w:t>two</w:t></w:r>',
  )
  const paragraph = document.model.stories[0]?.paragraphs[0]
  if (!paragraph) throw new Error('Missing paragraph')
  const state = emptyDraftState()
  state.deletedParagraphIds = [paragraph.id]
  const pending = buildPendingRedlines(document.model, state)
  const projection = inlineChanges(
    paragraph,
    document.model.changes,
    'word/document.xml',
    pendingParagraphChanges(pending, paragraph.id),
  )
  expect(projection.text).toBe('one earlier two')
  expect(projection.editableText).toBe('')
  expect(
    projection.spans.map((span) => [span.change.text, span.pending === true]),
  ).toEqual([
    ['one ', true],
    ['earlier ', false],
    ['two', true],
  ])
  expect(
    projection.paragraph.runs
      .filter((run) => run.id.startsWith('pending:'))
      .map((run) => run.preservedXmlFragments),
  ).toEqual(
    paragraph.runs
      .filter((run) => run.text)
      .map((run) => run.preservedXmlFragments),
  )
  const empty = await fixture('<w:r/><w:r/>')
  const emptyParagraph = empty.model.stories[0]?.paragraphs[0]
  if (!emptyParagraph) throw new Error('Missing empty paragraph')
  const deleted = emptyDraftState()
  deleted.deletedParagraphIds = [emptyParagraph.id]
  const emptyProjection = inlineChanges(
    emptyParagraph,
    [],
    'word/document.xml',
    pendingParagraphChanges(
      buildPendingRedlines(empty.model, deleted),
      emptyParagraph.id,
    ),
  )
  expect(emptyProjection.text).toBe('¶')
  expect(emptyProjection.spans).toHaveLength(1)
})

it('keeps a pending deletion when pending range formatting splits its run', async () => {
  const document = await fixture('<w:r><w:t>abc def ghi</w:t></w:r>')
  const paragraph = document.model.stories[0]?.paragraphs[0]
  const run = paragraph?.runs[0]
  if (!paragraph || !run) throw new Error('Missing fixture run')
  const state = emptyDraftState()
  state.drafts[run.id] = 'abc def gh'
  const pending = buildPendingRedlines(document.model, state)
  const painted = projectRangeEmphasis(
    effectiveParagraph(paragraph, state.drafts),
    [{ paragraphId: paragraph.id, from: 0, to: 3, bold: true }],
  )
  expect(painted.runs.length).toBeGreaterThan(1)
  const projection = inlineChanges(
    painted,
    document.model.changes,
    'word/document.xml',
    pendingParagraphChanges(pending, paragraph.id),
  )
  expect(projection.text).toBe('abc def ghi')
  expect(projection.spans.some((span) => span.deleted && span.pending)).toBe(
    true,
  )
})
