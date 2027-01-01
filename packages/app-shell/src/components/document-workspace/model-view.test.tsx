import '@obiter/test-dom'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'bun:test'
import type { DocumentModelWire } from '@obiter/contracts'
import { layoutDocument } from '../../document-page-engine'
import { DocumentModelPage } from './model-view'
import type { ParagraphWordEdit } from './model-paragraph-editor'

const model: DocumentModelWire = {
  version: 1,
  stories: [
    {
      partName: 'word/document.xml',
      kind: 'document',
      paragraphs: [
        {
          id: 'p1',
          runs: [
            {
              id: 'r1',
              text: 'Alice Example overview',
              preservedXmlFragments: [],
            },
          ],
          preservedXmlFragments: ['<w:bookmarkStart w:id="1"/>'],
        },
      ],
      preservedXmlFragments: [],
      fields: [],
      unanchoredFieldParagraphIds: [],
    },
  ],
  styles: [],
  numbering: [],
  relationships: [],
  preservedXmlFragments: [],
  changes: [
    {
      id: 'c1',
      kind: 'insert',
      inlinePosition: null,
      elementName: 'ins',
      text: 'Alice',
      storyPartName: 'word/document.xml',
      runId: 'r1',
      paragraphId: 'p1',
    },
  ],
  comments: [],
  trackRevisions: false,
  markings: {
    documentKind: null,
    draft: false,
    privileged: false,
    withoutPrejudice: false,
  },
}

const tabledModel: DocumentModelWire = {
  ...model,
  stories: [
    {
      partName: 'word/document.xml',
      kind: 'document',
      paragraphs: [
        {
          id: 'para-w14-AABBCCDD',
          runs: [{ id: 'r1', text: 'Particulars', preservedXmlFragments: [] }],
          preservedXmlFragments: [],
        },
        {
          id: 'para-w14-EEFF0011',
          runs: [{ id: 'r2', text: 'Details', preservedXmlFragments: [] }],
          preservedXmlFragments: [],
        },
      ],
      preservedXmlFragments: [
        '<w:tbl><w:tr><w:tc><w:p w14:paraId="AABBCCDD"><w:r><w:t>Particulars</w:t></w:r></w:p></w:tc><w:tc><w:p w14:paraId="EEFF0011"><w:r><w:t>Details</w:t></w:r></w:p></w:tc></w:tr></w:tbl>',
      ],
      fields: [],
      unanchoredFieldParagraphIds: [],
    },
  ],
}

afterEach(() => {
  cleanup()
})

describe('DocumentModelPage', () => {
  it('renders run text and never the preserved XML', () => {
    render(
      <DocumentModelPage
        model={model}
        selectedParagraphId={null}
        onSelectParagraph={() => undefined}
      />,
    )

    expect(screen.getByText('Alice Example overview')).toBeTruthy()
    expect(screen.queryByText('Unmodelled content')).toBeNull()
    expect(screen.queryByText('<w:bookmarkStart w:id="1"/>')).toBeNull()
    expect(screen.queryByRole('img', { name: 'Header image' })).toBeNull()
  })

  it('places header and footer text in the page margins', () => {
    const paged: DocumentModelWire = {
      ...model,
      stories: [
        ...model.stories,
        {
          partName: 'word/header1.xml',
          kind: 'header',
          paragraphs: [
            {
              id: 'h1',
              runs: [
                {
                  id: 'hr1',
                  text: 'Acme LLP',
                  preservedXmlFragments: [],
                },
              ],
              preservedXmlFragments: [],
            },
          ],
          preservedXmlFragments: [],
          fields: [],
          unanchoredFieldParagraphIds: [],
        },
        {
          partName: 'word/footer1.xml',
          kind: 'footer',
          paragraphs: [
            {
              id: 'f1',
              runs: [
                {
                  id: 'fr1',
                  text: 'Confidential',
                  preservedXmlFragments: [],
                },
              ],
              preservedXmlFragments: [],
            },
          ],
          preservedXmlFragments: [],
          fields: [],
          unanchoredFieldParagraphIds: [],
        },
      ],
    }
    render(
      <DocumentModelPage
        model={paged}
        selectedParagraphId={null}
        onSelectParagraph={() => undefined}
      />,
    )
    expect(screen.getByLabelText('Document header').textContent).toContain(
      'Acme LLP',
    )
    expect(screen.getByLabelText('Document footer').textContent).toContain(
      'Confidential',
    )
    const body = screen.getByLabelText('Document body')
    const header = screen.getByLabelText('Document header')
    const footer = screen.getByLabelText('Document footer')
    expect(body.className).toContain('overflow-clip')
    expect(Number.parseFloat(body.style.height)).toBeGreaterThan(0)
    expect(Number.parseFloat(header.style.height)).toBeGreaterThan(0)
    expect(Number.parseFloat(footer.style.height)).toBeGreaterThan(0)
    expect(
      Number.parseFloat(header.style.height) +
        Number.parseFloat(body.style.height) +
        Number.parseFloat(footer.style.height),
    ).toBe(Number.parseFloat(body.parentElement?.style.height ?? ''))
  })

  it('keeps table cell text in a table instead of a flat list', () => {
    render(
      <DocumentModelPage
        model={tabledModel}
        selectedParagraphId={null}
        onSelectParagraph={() => undefined}
      />,
    )
    expect(screen.getByText('Particulars').closest('table')).toBeTruthy()
    expect(screen.getByText('Details').closest('td')).toBeTruthy()
  })

  it('edits table cell text through the same paragraph editor as the body', () => {
    const edits: Array<{ type: string; paragraphId: string }> = []
    render(
      <DocumentModelPage
        model={tabledModel}
        selectedParagraphId="para-w14-AABBCCDD"
        onSelectParagraph={() => undefined}
        editing
        onWordEdit={(edit) =>
          edits.push({ type: edit.type, paragraphId: edit.paragraphId })
        }
      />,
    )
    const fields = screen.getAllByLabelText('Paragraph text')
    expect(fields).toHaveLength(1)
    const first = fields[0]
    if (!first) throw new Error('expected cell editor')
    fireEvent.change(first, {
      target: { value: 'Particulars of claim' },
    })
    expect(edits[0]).toEqual({
      type: 'replace',
      paragraphId: 'para-w14-AABBCCDD',
    })
  })

  it('renders a paragraph slice when the layout splits a page', () => {
    const first = model.stories[0]?.paragraphs[0]
    if (!first) throw new Error('expected paragraph')
    render(
      <DocumentModelPage
        model={model}
        pageBlocks={[{ type: 'paragraph', paragraph: first, from: 0, to: 5 }]}
        selectedParagraphId={null}
        onSelectParagraph={() => undefined}
      />,
    )
    expect(screen.getByText('Alice')).toBeTruthy()
    expect(screen.queryByText('Alice Example overview')).toBeNull()
  })

  it('keeps the typing caret on the page slice that can hold it', () => {
    const first = model.stories[0]?.paragraphs[0]
    if (!first) throw new Error('expected paragraph')
    render(
      <DocumentModelPage
        model={model}
        pageBlocks={[
          { type: 'paragraph', paragraph: first, from: 0, to: 5 },
          { type: 'paragraph', paragraph: first, from: 5, to: 22 },
        ]}
        selectedParagraphId="p1"
        restoreCaret={{ paragraphId: 'p1', offset: 5 }}
        onSelectParagraph={() => undefined}
        editing
      />,
    )
    const fields = screen.getAllByLabelText(
      'Paragraph text',
    ) as HTMLTextAreaElement[]
    expect(fields).toHaveLength(1)
    expect(fields[0]?.value).toBe(' Example overview')
  })

  it('deletes a character of a pending paragraph on Backspace away from the start', () => {
    const edits: ParagraphWordEdit[] = []
    render(
      <DocumentModelPage
        model={model}
        pageBlocks={[
          {
            type: 'paragraph',
            paragraph: {
              id: 'ins1',
              runs: [{ id: 'ins1', text: 'Hello', preservedXmlFragments: [] }],
              preservedXmlFragments: [],
            },
          },
        ]}
        inserts={[{ clientId: 'ins1', afterParagraphId: 'p1', text: 'Hello' }]}
        selectedParagraphId="ins1"
        onSelectParagraph={() => undefined}
        onWordEdit={(edit) => edits.push(edit)}
      />,
    )
    const field = screen.getByLabelText(
      'Pending paragraph text',
    ) as HTMLTextAreaElement
    field.setSelectionRange(5, 5)
    fireEvent.keyDown(field, { key: 'Backspace' })
    expect(edits).toEqual([
      { type: 'deleteBackward', paragraphId: 'ins1', offset: 5 },
    ])
  })

  it('joins a pending paragraph into the previous one on Backspace at the start', () => {
    const edits: ParagraphWordEdit[] = []
    render(
      <DocumentModelPage
        model={model}
        pageBlocks={[
          {
            type: 'paragraph',
            paragraph: {
              id: 'ins1',
              runs: [{ id: 'ins1', text: 'Hello', preservedXmlFragments: [] }],
              preservedXmlFragments: [],
            },
          },
        ]}
        inserts={[{ clientId: 'ins1', afterParagraphId: 'p1', text: 'Hello' }]}
        selectedParagraphId="ins1"
        onSelectParagraph={() => undefined}
        onWordEdit={(edit) => edits.push(edit)}
      />,
    )
    const field = screen.getByLabelText(
      'Pending paragraph text',
    ) as HTMLTextAreaElement
    field.setSelectionRange(0, 0)
    fireEvent.keyDown(field, { key: 'Backspace' })
    expect(edits).toEqual([
      { type: 'deleteBackward', paragraphId: 'ins1', offset: 0 },
    ])
  })

  it('joins a paragraph into the previous one on Backspace at the start', () => {
    const story = model.stories[0]
    if (!story) throw new Error('expected story')
    const edits: ParagraphWordEdit[] = []
    const two: DocumentModelWire = {
      ...model,
      stories: [
        {
          ...story,
          paragraphs: [
            {
              id: 'p1',
              runs: [{ id: 'r1', text: 'Hello', preservedXmlFragments: [] }],
              preservedXmlFragments: [],
            },
            {
              id: 'p2',
              runs: [{ id: 'r2', text: 'World', preservedXmlFragments: [] }],
              preservedXmlFragments: [],
            },
          ],
        },
      ],
    }
    render(
      <DocumentModelPage
        model={two}
        selectedParagraphId="p2"
        onSelectParagraph={() => undefined}
        editing
        onWordEdit={(edit) => edits.push(edit)}
      />,
    )
    const field = screen.getByLabelText('Paragraph text') as HTMLTextAreaElement
    field.setSelectionRange(0, 0)
    fireEvent.keyDown(field, { key: 'Backspace' })
    expect(edits).toEqual([
      { type: 'deleteBackward', paragraphId: 'p2', offset: 0 },
    ])
  })

  it('deletes the previous run character on Backspace at the start of a later run', () => {
    const story = model.stories[0]
    if (!story) throw new Error('expected story')
    const edits: ParagraphWordEdit[] = []
    const linked: DocumentModelWire = {
      ...model,
      stories: [
        {
          ...story,
          paragraphs: [
            {
              id: 'p1',
              runs: [
                { id: 'r1', text: 'with ', preservedXmlFragments: [] },
                { id: 'r2', text: 'Acme', preservedXmlFragments: [] },
              ],
              preservedXmlFragments: [],
            },
          ],
        },
      ],
    }
    render(
      <DocumentModelPage
        model={linked}
        selectedParagraphId="p1"
        onSelectParagraph={() => undefined}
        editing
        onWordEdit={(edit) => edits.push(edit)}
      />,
    )
    const field = screen.getByLabelText('Paragraph text') as HTMLTextAreaElement
    field.setSelectionRange(5, 5)
    fireEvent.keyDown(field, { key: 'Backspace' })
    expect(edits).toEqual([
      { type: 'deleteBackward', paragraphId: 'p1', offset: 5 },
    ])
  })

  it('keeps a page-split fragment editable and addresses its edits from the paragraph start', () => {
    const first = model.stories[0]?.paragraphs[0]
    if (!first) throw new Error('expected paragraph')
    const edits: ParagraphWordEdit[] = []
    render(
      <DocumentModelPage
        model={model}
        pageBlocks={[{ type: 'paragraph', paragraph: first, from: 6, to: 22 }]}
        selectedParagraphId="p1"
        onSelectParagraph={() => undefined}
        editing
        onWordEdit={(edit) => edits.push(edit)}
      />,
    )
    const field = screen.getByLabelText('Paragraph text') as HTMLTextAreaElement
    expect(field.value).toBe('Example overview')
    fireEvent.change(field, { target: { value: 'Example note' } })
    expect(edits).toEqual([
      {
        type: 'replace',
        paragraphId: 'p1',
        offset: 14,
        from: 14,
        to: 22,
        insert: 'note',
      },
    ])
  })

  it('deletes the character before a continuation slice on Backspace at the start', () => {
    const first = model.stories[0]?.paragraphs[0]
    if (!first) throw new Error('expected paragraph')
    const edits: ParagraphWordEdit[] = []
    render(
      <DocumentModelPage
        model={model}
        pageBlocks={[{ type: 'paragraph', paragraph: first, from: 6, to: 22 }]}
        selectedParagraphId="p1"
        onSelectParagraph={() => undefined}
        editing
        onWordEdit={(edit) => edits.push(edit)}
      />,
    )
    const field = screen.getByLabelText('Paragraph text') as HTMLTextAreaElement
    field.setSelectionRange(0, 0)
    fireEvent.keyDown(field, { key: 'Backspace' })
    expect(edits).toEqual([
      { type: 'deleteBackward', paragraphId: 'p1', offset: 6 },
    ])
  })

  it('paints list markers and footnote marks from the model', () => {
    const listed: DocumentModelWire = {
      ...model,
      numbering: [
        {
          numberingId: '1',
          sourceFragment: '<w:num w:numId="1"/>',
          levels: [
            {
              ilvl: 0,
              start: 1,
              numFmt: 'decimal',
              lvlText: '%1.',
              indentLeftTwips: 720,
              hangingTwips: 360,
            },
          ],
        },
      ],
      stories: [
        {
          partName: 'word/document.xml',
          kind: 'document',
          paragraphs: [
            {
              id: 'p1',
              runs: [
                {
                  id: 'r1',
                  text: 'Alice Example overview',
                  preservedXmlFragments: ['<w:footnoteReference w:id="1"/>'],
                },
              ],
              preservedXmlFragments: [
                '<w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>',
              ],
            },
          ],
          preservedXmlFragments: [],
          fields: [],
          unanchoredFieldParagraphIds: [],
        },
        {
          partName: 'word/footnotes.xml',
          kind: 'footnotes',
          paragraphs: [
            {
              id: 'fn1',
              runs: [
                {
                  id: 'fnr1',
                  text: 'Alice Example footnote',
                  preservedXmlFragments: [],
                },
              ],
              preservedXmlFragments: [],
            },
          ],
          preservedXmlFragments: [
            '<w:footnote w:id="1"><w:p><w:r><w:t>Alice Example footnote</w:t></w:r></w:p></w:footnote>',
          ],
          fields: [],
          unanchoredFieldParagraphIds: [],
        },
      ],
    }
    const pages = layoutDocument(listed)
    render(
      <DocumentModelPage
        model={listed}
        pageBlocks={pages[0]?.blocks}
        pageLayout={pages[0]}
        selectedParagraphId={null}
        onSelectParagraph={() => undefined}
      />,
    )
    expect(screen.getByText('1.')).toBeTruthy()
    expect(screen.getByText('1.').getAttribute('aria-hidden')).toBeNull()
    expect(screen.getByLabelText('Footnote 1')).toBeTruthy()
    expect(screen.getByText('Alice Example footnote')).toBeTruthy()
  })
})
