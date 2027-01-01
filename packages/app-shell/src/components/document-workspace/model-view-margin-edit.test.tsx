import '@obiter/test-dom'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'bun:test'
import type { DocumentModelWire } from '@obiter/contracts'
import { DocumentModelPage } from './model-view'

function paragraph(id: string, text: string) {
  return {
    id,
    runs: [{ id: `${id}-r`, text, preservedXmlFragments: [] as string[] }],
    preservedXmlFragments: [] as string[],
  }
}

const header = {
  partName: 'word/header1.xml',
  kind: 'header' as const,
  paragraphs: [paragraph('h1', 'Running head')],
  preservedXmlFragments: [] as string[],
  fields: [],
  unanchoredFieldParagraphIds: [],
}

const model: DocumentModelWire = {
  version: 1,
  stories: [
    {
      partName: 'word/document.xml',
      kind: 'document',
      paragraphs: [paragraph('p1', 'Body text')],
      preservedXmlFragments: [],
      fields: [],
      unanchoredFieldParagraphIds: [],
    },
    header,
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

afterEach(() => {
  cleanup()
})

it('paints runless header drafts and joined header tails after editing closes', () => {
  const body = model.stories[0]
  if (!body) throw new Error('Missing body')
  for (const original of ['', 'Head ']) {
    const margin = {
      ...header,
      paragraphs: [
        {
          ...paragraph('h1', original),
          runs: original ? paragraph('h1', original).runs : [],
        },
      ],
    }
    const { unmount } = render(
      <DocumentModelPage
        model={{ ...model, stories: [body, margin] }}
        selectedParagraphId={null}
        onSelectParagraph={() => undefined}
        drafts={{ tail: 'Typed tail' }}
        extraRuns={{
          h1: [{ id: 'tail', text: 'tail', preservedXmlFragments: [] }],
        }}
      />,
    )
    expect(screen.getByLabelText('Document header').textContent).toContain(
      original + 'Typed tail',
    )
    unmount()
  }
})
