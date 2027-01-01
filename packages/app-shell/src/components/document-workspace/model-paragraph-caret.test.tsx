import '@obiter/test-dom'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'bun:test'
import type {
  DocumentModelWire,
  DocumentParagraphWire,
} from '@obiter/contracts'
import type { ParagraphWordEdit } from './model-paragraph'
import { DocumentModelPage } from './model-view'

afterEach(() => {
  cleanup()
})

function para(
  id: string,
  text: string,
  fragments: string[] = [],
): DocumentParagraphWire {
  return {
    id,
    runs: [
      {
        id: `${id}-r`,
        text,
        preservedXmlFragments: fragments,
      },
    ],
    preservedXmlFragments: [],
  }
}

function doc(...paragraphs: DocumentParagraphWire[]): DocumentModelWire {
  return {
    version: 1,
    stories: [
      {
        partName: 'word/document.xml',
        kind: 'document',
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

describe('click caret on a rendered paragraph', () => {
  it('selects the clicked character offset, not 0', () => {
    const selected: Array<{ id: string; offset?: number }> = []
    const model = doc(para('p1', 'Alice Example'))
    render(
      <DocumentModelPage
        model={model}
        selectedParagraphId={null}
        onSelectParagraph={(id, offset) => selected.push({ id, offset })}
        editing
      />,
    )
    const text = screen.getByText('Alice Example')
    const node = text.firstChild
    if (!(node instanceof Text)) throw new Error('expected text node')
    const caretPositionFromPoint = (
      document as Document & {
        caretPositionFromPoint?: (
          x: number,
          y: number,
        ) => {
          offsetNode: Node
          offset: number
        } | null
      }
    ).caretPositionFromPoint
    Object.assign(document, {
      caretPositionFromPoint: () => ({ offsetNode: node, offset: 5 }),
    })
    fireEvent.click(text, { clientX: 24, clientY: 12 })
    Object.assign(document, { caretPositionFromPoint })
    expect(selected).toEqual([{ id: 'p1', offset: 5 }])
  })
})

describe('arrow keys across paragraphs', () => {
  const two = doc(para('p1', 'abcdef'), para('p2', 'ghijkl'))

  function field() {
    return screen.getByLabelText('Paragraph text') as HTMLTextAreaElement
  }

  it('does not split the paragraph on Enter during an IME composition', () => {
    const edits: ParagraphWordEdit[] = []
    render(
      <DocumentModelPage
        model={two}
        selectedParagraphId="p1"
        restoreCaret={{ paragraphId: 'p1', offset: 3 }}
        onSelectParagraph={() => undefined}
        editing
        onWordEdit={(edit) => edits.push(edit)}
      />,
    )
    const node = field()
    fireEvent.compositionStart(node)
    fireEvent.keyDown(node, { key: 'Enter' })
    fireEvent.keyDown(node, { key: 'Enter', isComposing: true })
    expect(edits).toEqual([])
  })
})
