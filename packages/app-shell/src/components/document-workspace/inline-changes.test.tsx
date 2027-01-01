import { emptyEditorState } from '../../document-word-edits'
import '@obiter/test-dom'
import { afterEach, expect, it } from 'bun:test'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type {
  DocumentModelWire,
  DocumentChangeWire,
  DocumentParagraphWire,
} from '@obiter/contracts'
import { ModelParagraph } from './model-paragraph-memo'
import type { ParagraphWordEdit } from './model-paragraph'
import {
  applyReplaceDocumentRange,
  documentRangeRefusal,
} from '../../document-range-edits'
import {
  refusalMessage,
  TRACKED_CHANGE_BLOCKS_JOIN,
} from './document-selection-notices'

const paragraph: DocumentParagraphWire = {
  id: 'p',
  runs: [
    { id: 'a', text: 'Order ', preservedXmlFragments: [] },
    { id: 'b', text: ' units', preservedXmlFragments: [] },
  ],
  preservedXmlFragments: [],
}
const changes: DocumentChangeWire[] = [
  {
    id: 'del',
    elementName: 'del',
    kind: 'delete',
    text: '60,000',
    paragraphId: 'p',
    storyPartName: 'word/document.xml',
    inlinePosition: { beforeRunId: 'b' },
  },
  {
    id: 'ins',
    elementName: 'ins',
    kind: 'insert',
    text: '50,000',
    paragraphId: 'p',
    storyPartName: 'word/document.xml',
    inlinePosition: { beforeRunId: 'b' },
  },
]
afterEach(cleanup)
function modelOf(
  paragraphs: DocumentParagraphWire[],
  changes: DocumentChangeWire[],
): DocumentModelWire {
  return {
    version: 1,
    trackRevisions: false,
    stories: [
      {
        kind: 'document',
        partName: 'word/document.xml',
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
    changes,
    comments: [],
    markings: {
      documentKind: null,
      draft: false,
      privileged: false,
      withoutPrejudice: false,
    },
  }
}
function mount(
  editing = false,
  p = paragraph,
  c = changes,
  onWordEdit?: (edit: ParagraphWordEdit) => void,
) {
  return render(
    <ModelParagraph
      paragraph={p}
      changes={c}
      selected={editing}
      editing={editing}
      onSelectParagraph={() => undefined}
      onWordEdit={onWordEdit}
      restoreCaret={{ paragraphId: 'p', offset: 7 }}
      storyPartName="word/document.xml"
      relationships={[]}
      imageUrls={{}}
      styles={[]}
      wrapWidthPx={500}
      story={{ kind: 'document', partName: 'word/document.xml' }}
    />,
  )
}
it('paints adjacent revisions inline, including a wholly tracked paragraph', () => {
  const { container, unmount } = mount()
  expect(container.querySelector('[data-paragraph-text]')?.textContent).toBe(
    'Order 60,00050,000 units',
  )
  expect(
    container
      .querySelector('[data-change-kind="delete"]')
      ?.getAttribute('style'),
  ).toContain('line-through')
  expect(
    container
      .querySelector('[data-change-kind="insert"]')
      ?.getAttribute('style'),
  ).toContain('underline')
  unmount()
  const whole = changes.map((change) => ({
    ...change,
    inlinePosition: { beforeRunId: null },
  }))
  const rendered = mount(false, { ...paragraph, runs: [] }, whole)
  expect(
    rendered.container.querySelector('[data-paragraph-text]')?.textContent,
  ).toBe('60,00050,000')
})
it('maps typing, selection deletion, backspace and splitting to editable offsets', () => {
  const edits: ParagraphWordEdit[] = []
  mount(true, paragraph, changes, (edit) => edits.push(edit))
  const field = screen.getByLabelText<HTMLTextAreaElement>('Paragraph text')
  expect(field.value).toBe('Order 60,00050,000 units')
  expect(field.selectionStart).toBe(19)
  fireEvent.change(field, { target: { value: 'Order 60,00050,000 uXnits' } })
  expect(edits.at(-1)).toMatchObject({
    type: 'replace',
    from: 8,
    to: 8,
    insert: 'X',
  })
  field.setSelectionRange(6, 18)
  fireEvent.change(field, { target: { value: 'Order units' } })
  expect(edits.at(-1)?.insert).not.toContain('60,000')
  field.setSelectionRange(19, 19)
  fireEvent.keyDown(field, { key: 'Backspace' })
  expect(edits.at(-1)).toMatchObject({ type: 'deleteBackward', offset: 7 })
  fireEvent.keyDown(field, { key: 'Enter' })
  expect(edits.at(-1)).toMatchObject({ type: 'split', offset: 7 })
})
it('copies only editable characters and jumps across tracked content', () => {
  mount(true)
  const field = screen.getByLabelText<HTMLTextAreaElement>('Paragraph text')
  field.setSelectionRange(0, field.value.length)
  const copied: string[] = []
  fireEvent.copy(field, {
    clipboardData: {
      setData: (_kind: string, text: string) => copied.push(text),
    },
  })
  expect(copied).toEqual(['Order  units'])
  field.setSelectionRange(6, 6)
  fireEvent.keyDown(field, { key: 'ArrowRight' })
  expect(field.selectionStart).toBe(19)
  field.setSelectionRange(6, 6)
  fireEvent.keyDown(field, { key: 'ArrowRight', shiftKey: true })
  expect(field.selectionStart).toBe(6)
  expect(field.selectionEnd).toBe(19)
})

it('refuses a range that would remove a revised paragraph, not one inside it', () => {
  const plain = (id: string) => ({ ...paragraph, id })
  const model = modelOf([plain('first'), paragraph, plain('last')], changes)
  const at = (paragraphId: string, offset = 1) => ({ paragraphId, offset })
  const range = (from: string, to: string) =>
    documentRangeRefusal(model, emptyEditorState(), at(from), at(to, 3))
  expect(
    applyReplaceDocumentRange(
      model,
      emptyEditorState(),
      at('first'),
      at('last'),
      '',
    ),
  ).toBeUndefined()
  expect(refusalMessage(range('first', 'p'), false, false)).toBe(
    TRACKED_CHANGE_BLOCKS_JOIN,
  )
  expect(range('p', 'p')).toBeNull()
})
