import '@obiter/test-dom'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'
import type { DocumentModelWire } from '@obiter/contracts'
import {
  mountWorkspace,
  multiParagraphModel,
  paragraph,
  selectBodyParagraph,
  command,
} from './docx-workspace-harness'
import { clickParagraph, placeCaret } from './paragraph-selection-harness'

function field(): HTMLTextAreaElement {
  const editor = screen.getByLabelText('Paragraph text')
  if (!(editor instanceof HTMLTextAreaElement)) {
    throw new Error('Paragraph field is missing.')
  }
  return editor
}

function textEditLineage() {
  return {
    version: 1 as const,
    baseVersionId: 'ver_1',
    versionId: 'ver_2',
    acceptedOperations: [0],
    paragraphs: [
      {
        fromParagraphId: 'p1',
        toParagraphId: 'p1',
        runs: [
          {
            runIndex: 0,
            segments: [{ fromRunId: 'r1', fromOffset: 0, toOffset: 0 }],
          },
        ],
      },
    ],
  }
}

function undoButton() {
  return command('Undo')
}

function redoButton() {
  return command('Redo')
}

function saveButton() {
  return command('Save')
}

function twoParagraphs() {
  return multiParagraphModel([
    paragraph('p1', 'Hello'),
    paragraph('p2', 'tail'),
  ])
}

function helloModel(text: string): DocumentModelWire {
  return multiParagraphModel([
    {
      id: 'p1',
      runs: [{ id: 'r1', text, preservedXmlFragments: [] }],
      preservedXmlFragments: [],
    },
  ])
}

describe('DocxWorkspace redo', () => {
  it('steps several edits back and forward in order', () => {
    mountWorkspace({})
    selectBodyParagraph()

    fireEvent.change(field(), { target: { value: 'Hello a' } })
    fireEvent.change(field(), { target: { value: 'Hello a b' } })

    fireEvent.click(undoButton())
    expect(field().value).toBe('Hello a')
    fireEvent.click(undoButton())
    expect(field().value).toBe('Hello')
    expect(redoButton()).toHaveProperty('disabled', false)

    fireEvent.click(redoButton())
    expect(field().value).toBe('Hello a')
    fireEvent.click(redoButton())
    expect(field().value).toBe('Hello a b')
    expect(redoButton()).toHaveProperty('disabled', true)
  })

  it('discards the redo branch when a new edit follows an undo', () => {
    mountWorkspace({})
    selectBodyParagraph()

    fireEvent.change(field(), { target: { value: 'Hello a' } })
    fireEvent.change(field(), { target: { value: 'Hello a b' } })
    fireEvent.click(undoButton())
    expect(field().value).toBe('Hello a')
    expect(redoButton()).toHaveProperty('disabled', false)

    fireEvent.change(field(), { target: { value: 'Hello a c' } })
    expect(field().value).toBe('Hello a c')
    expect(redoButton()).toHaveProperty('disabled', true)

    fireEvent.keyDown(field(), { key: 'z', ctrlKey: true, shiftKey: true })
    expect(field().value).toBe('Hello a c')
  })

  it('restores a split paragraph with its text and moves the caret into it', () => {
    mountWorkspace({})
    selectBodyParagraph()

    const editor = field()
    editor.focus()
    fireEvent.keyDown(editor, { key: 'Enter' })
    const pending = screen.getByLabelText<HTMLTextAreaElement>(
      'Pending paragraph text',
    )
    fireEvent.change(pending, { target: { value: 'World' } })

    fireEvent.click(undoButton())
    expect(
      screen.getByLabelText<HTMLTextAreaElement>('Pending paragraph text')
        .value,
    ).toBe('')
    fireEvent.click(undoButton())
    expect(screen.queryByLabelText('Pending paragraph text')).toBeNull()
    expect(field().value).toBe('Hello')

    fireEvent.click(redoButton())
    expect(
      screen.getByLabelText<HTMLTextAreaElement>('Pending paragraph text')
        .value,
    ).toBe('')
    expect(
      screen.getByLabelText('Pending paragraph').getAttribute('aria-current'),
    ).toBe('true')
    fireEvent.click(redoButton())
    expect(
      screen.getByLabelText<HTMLTextAreaElement>('Pending paragraph text')
        .value,
    ).toBe('World')
  })

  it('restores a paragraph join across undo and redo', () => {
    mountWorkspace({ models: { doc_1: twoParagraphs() } })
    clickParagraph('p2')
    placeCaret(0)
    fireEvent.keyDown(field(), { key: 'Backspace' })

    expect(field().value).toBe('Hellotail')
    expect(document.querySelector('[data-paragraph-id="p2"]')).toBeNull()

    fireEvent.click(undoButton())
    expect(field().value).toBe('Hello')
    expect(document.querySelector('[data-paragraph-id="p2"]')).toBeTruthy()

    fireEvent.click(redoButton())
    expect(field().value).toBe('Hellotail')
    expect(document.querySelector('[data-paragraph-id="p2"]')).toBeNull()
  })
})

describe('DocxWorkspace redo and save boundaries', () => {
  it('sends the redone edit on the next save', async () => {
    const editAsync = vi.fn().mockResolvedValue({
      documentId: 'doc_1',
      versionId: 'ver_2',
      versionNumber: 2,
    })
    mountWorkspace({ editAsync })
    selectBodyParagraph()

    fireEvent.change(field(), { target: { value: 'Hello world' } })
    fireEvent.click(undoButton())
    expect(saveButton()).toHaveProperty('disabled', true)

    fireEvent.click(redoButton())
    expect(field().value).toBe('Hello world')
    expect(saveButton()).toHaveProperty('disabled', false)

    fireEvent.click(saveButton())
    await waitFor(() => expect(editAsync).toHaveBeenCalledTimes(1))
    const call = editAsync.mock.calls[0]?.[0] as {
      operations?: Array<{ type: string; text?: string }>
    }
    expect(call.operations).toEqual([
      expect.objectContaining({
        type: 'replace_run_text',
        text: 'Hello world',
      }),
    ])
  })

  it('keeps an undo made while a save was in flight as unsent work', async () => {
    let saved = false
    let resolveFirst: (value: unknown) => void = () => undefined
    const editAsync = vi.fn().mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = (value) => {
            saved = true
            resolve(value)
          }
        }),
    )
    mountWorkspace({
      editAsync,
      modelFor: () =>
        saved
          ? {
              versionId: 'ver_2',
              versionNumber: 2,
              model: helloModel('Hello second'),
            }
          : {
              versionId: 'ver_1',
              versionNumber: 1,
              model: helloModel('Hello'),
            },
    })
    selectBodyParagraph()

    fireEvent.change(field(), { target: { value: 'Hello first' } })
    fireEvent.change(field(), { target: { value: 'Hello second' } })
    fireEvent.click(saveButton())
    await waitFor(() => expect(editAsync).toHaveBeenCalledTimes(1))

    fireEvent.click(undoButton())
    expect(field().value).toBe('Hello first')
    await act(async () => {
      resolveFirst({
        documentId: 'doc_1',
        versionId: 'ver_2',
        versionNumber: 2,
        lineage: textEditLineage(),
      })
    })

    expect(field().value).toBe('Hello first')
    expect(saveButton()).toHaveProperty('disabled', false)
    expect(redoButton()).toHaveProperty('disabled', true)
    fireEvent.click(undoButton())
    expect(field().value).toBe('Hello')
  })
})
