import { describe, expect, it } from 'bun:test'
import {
  applyDocumentEdits,
  createSyntheticDocx,
  decideTrackedChanges,
  parseDocx,
  serialiseDocx,
} from '@scribo/ooxml'
import type {
  DocumentEditOperation,
  DocumentModelWire,
} from '@obiter/contracts'
import { emptyDraftState } from '../../document-draft-state'
import { documentStory, paragraphPlainText } from '../../document-model-text'
import { cleanView } from './scribo-clean-view'

const reviewer = { author: 'Sam Example', date: '2026-01-01T00:00:00.000Z' }

async function tracked(
  edit: (model: DocumentModelWire) => DocumentEditOperation[],
) {
  const document = await parseDocx(
    await createSyntheticDocx([
      { text: 'Pay in 30 days.', paraId: '00000001' },
      { text: 'Second clause.', paraId: '00000002' },
      { text: 'Third clause.', paraId: '00000003' },
    ]),
  )
  const operations = edit(document.model)
  if (operations.length > 0) applyDocumentEdits(document, operations, reviewer)
  return parseDocx(await serialiseDocx(document))
}

const runId = (model: DocumentModelWire, index: number) =>
  documentStory(model)?.paragraphs[index]?.runs[0]?.id ?? ''

const texts = (model: DocumentModelWire, hidden: readonly string[] = []) =>
  (documentStory(model)?.paragraphs ?? [])
    .filter(({ id }) => !hidden.includes(id))
    .map((paragraph) => paragraphPlainText(paragraph))

describe('cleanView', () => {
  it('reads as the document would with every tracked change accepted', async () => {
    const document = await tracked((model) => [
      {
        type: 'replace_run_text',
        runId: runId(model, 0),
        text: 'Pay in 60 days.',
      },
      {
        type: 'delete_paragraph',
        paragraphId: documentStory(model)?.paragraphs[1]?.id ?? '',
      },
    ])
    expect(document.model.changes.length).toBeGreaterThan(1)
    const view = cleanView(document.model, emptyDraftState())

    decideTrackedChanges(
      document,
      document.model.changes.map(({ id }) => id),
      'accept',
    )
    const accepted = (await parseDocx(await serialiseDocx(document))).model
    expect(texts(view.model, view.state.deletedParagraphIds)).toEqual(
      texts(accepted).filter((text) => text !== ''),
    )
    expect(texts(view.model, view.state.deletedParagraphIds)).toEqual([
      'Pay in 60 days.',
      'Third clause.',
    ])
    expect(view.model.changes).toEqual([])
    expect(view.incomplete).toBe(false)
  })

  it('keeps unsaved edits and leaves the source model and draft unchanged', async () => {
    const { model } = await tracked((source) => [
      {
        type: 'replace_run_text',
        runId: runId(source, 0),
        text: 'Pay in 60 days.',
      },
    ])
    const state = emptyDraftState()
    state.drafts[runId(model, 1)] = 'Unsaved clause.'
    const before = structuredClone({ model, state })
    const view = cleanView(model, state)
    expect(view.state.drafts).toEqual(state.drafts)
    expect(runId(view.model, 1)).toBe(runId(model, 1))
    expect({ model, state }).toEqual(before)
  })

  it('says so when a deleted paragraph break or table cell cannot be hidden', async () => {
    const { model } = await tracked(() => [])
    const paragraphId = documentStory(model)?.paragraphs[0]?.id ?? ''
    const joined = cleanView(
      {
        ...model,
        changes: [
          {
            id: 'mark',
            kind: 'delete',
            elementName: 'del',
            storyPartName: 'word/document.xml',
            paragraphId,
            inlinePosition: null,
            text: '',
          },
        ],
      },
      emptyDraftState(),
    )
    expect(joined.incomplete).toBe(true)
    expect(joined.state.deletedParagraphIds).toEqual([])
    const table = cleanView(
      {
        ...model,
        stories: model.stories.map((story) => ({
          ...story,
          preservedXmlFragments: [
            '<w:tr><w:trPr><w:del w:id="1"/></w:trPr></w:tr>',
          ],
        })),
      },
      emptyDraftState(),
    )
    expect(table.incomplete).toBe(true)
  })
})
