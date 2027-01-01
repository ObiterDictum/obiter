import '@obiter/test-dom'
import { afterEach, expect, it } from 'bun:test'
import { cleanup, render } from '@testing-library/react'
import type {
  DocumentChangeWire,
  DocumentModelWire,
  DocumentParagraphWire,
} from '@obiter/contracts'
import { createBlankDocx, parseDocx } from '@scribo/ooxml'
import {
  collectEditOperations,
  replacedEmptyParagraphIds,
} from '../../document-edit-operations'
import { emptyDraftState } from '../../document-draft-state'
import { partitionDraftState } from '../../document-save-partition'
import {
  joinIntoPrevious,
  emptyEditorState,
  applyWordEdit,
  paragraphJoinRefusal,
} from '../../document-word-edits'
import { inlineChanges } from '@scribo/core'
import { effectiveParagraph } from '../../document-model-text'
import { ModelParagraph } from './model-paragraph-memo'

const paragraph: DocumentParagraphWire = {
  id: 'p',
  runs: [
    { id: 'a', text: 'Order ', preservedXmlFragments: [] },
    { id: 'b', text: ' units', preservedXmlFragments: [] },
  ],
  preservedXmlFragments: [],
}
const deletion: DocumentChangeWire = {
  id: 'del',
  elementName: 'del',
  kind: 'delete',
  text: '60,000',
  paragraphId: 'p',
  storyPartName: 'word/document.xml',
  inlinePosition: { beforeRunId: 'b' },
}
afterEach(cleanup)
async function modelOf(
  paragraphs = [paragraph],
  changes = [deletion],
): Promise<DocumentModelWire> {
  const { model } = await parseDocx(await createBlankDocx())
  const story = model.stories[0]
  if (!story) throw new Error('Missing body story')
  story.paragraphs = paragraphs
  model.changes = changes
  return model
}
it('blocks restored text instead of replacing a wholly tracked paragraph', async () => {
  const p = { ...paragraph, runs: [] }
  const model = await modelOf(
    [p],
    [{ ...deletion, inlinePosition: { beforeRunId: null } }],
  )
  const extras = { p: [{ id: 'extra', text: 'X', preservedXmlFragments: [] }] }
  expect([...replacedEmptyParagraphIds([p], extras, {}, model)]).toEqual([])
  expect(collectEditOperations(model, {}, [], [], extras)).toEqual([])
  const partition = partitionDraftState(model, {
    ...emptyDraftState(),
    extraRuns: extras,
  })
  expect(partition.keep.extraRuns).toEqual({})
  expect(partition.blocked).toEqual([
    expect.objectContaining({
      slot: { kind: 'extra-runs', key: 'extra:p', paragraphId: 'p' },
    }),
  ])
})

it('refuses local edits and joins whose save would erase tracked subtrees, not joins after them', async () => {
  const previous = {
    ...paragraph,
    id: 'previous',
    runs: [{ id: 'first', text: 'First', preservedXmlFragments: [] }],
  }
  const model = await modelOf([previous, paragraph])
  expect(paragraphJoinRefusal(model, emptyEditorState(), paragraph.id)).toBe(
    'tracked-change',
  )
  const trailing = { ...deletion, inlinePosition: { beforeRunId: null } }
  const into = await modelOf(
    [paragraph, { ...previous, id: 'next' }],
    [trailing],
  )
  const joined = joinIntoPrevious(into, emptyEditorState(), 'next')
  if (!joined) throw new Error('Expected the join to apply')
  const merged = effectiveParagraph(
    paragraph,
    joined.state.drafts,
    joined.state.extraRuns[paragraph.id],
  )
  expect(inlineChanges(merged, into.changes, deletion.storyPartName).text).toBe(
    'Order  unitsFirst60,000',
  )
  expect(
    collectEditOperations(
      into,
      joined.state.drafts,
      [],
      joined.state.deletedParagraphIds,
      joined.state.extraRuns,
    ),
  ).toContainEqual({
    type: 'replace_run_text',
    runId: 'b',
    text: ' unitsFirst',
  })
  const bare = await modelOf(
    [
      { ...paragraph, runs: [] },
      { ...previous, id: 'next' },
    ],
    [trailing],
  )
  expect(paragraphJoinRefusal(bare, emptyEditorState(), 'next')).toBe(
    'tracked-change',
  )
  const plain = await modelOf([previous, { ...previous, id: 'next' }], [])
  expect(joinIntoPrevious(plain, emptyEditorState(), 'next')).toBeDefined()
  const whole = await modelOf(
    [{ ...paragraph, runs: [] }],
    [{ ...deletion, inlinePosition: { beforeRunId: null } }],
  )
  expect(
    applyWordEdit(
      whole,
      emptyEditorState(),
      { type: 'replace', paragraphId: 'p', offset: 0, insert: 'X' },
      'new',
    ),
  ).toBeUndefined()
})
it('keeps an empty opaque revision read-only too', () => {
  const { container } = render(
    <ModelParagraph
      paragraph={{ ...paragraph, runs: [] }}
      changes={[
        {
          ...deletion,
          text: '',
          inlinePosition: { beforeRunId: null, segments: [] },
        },
      ]}
      selected
      editing
      onSelectParagraph={() => undefined}
      storyPartName="word/document.xml"
      relationships={[]}
      imageUrls={{}}
      styles={[]}
    />,
  )
  expect(container.querySelector('textarea')).toBeNull()
})
