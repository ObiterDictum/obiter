import '@obiter/test-dom'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'
import type { DocumentModelWire } from '@obiter/contracts'
import {
  mountWorkspace,
  multiParagraphModel,
  paragraph,
  rerenderWorkspace,
  command,
} from './docx-workspace-harness'

function field(): HTMLTextAreaElement {
  const editor = screen.getByLabelText('Paragraph text')
  if (!(editor instanceof HTMLTextAreaElement)) {
    throw new Error('Paragraph field is missing.')
  }
  return editor
}

function joinModel(): DocumentModelWire {
  return multiParagraphModel([
    paragraph('p0', 'head'),
    { id: 'p1', runs: [], preservedXmlFragments: [] },
    paragraph('p2', 'world'),
    paragraph('p3', 'tail'),
  ])
}

function focusFirstParagraph() {
  fireEvent.click(screen.getByText('head'))
}

function joinP2IntoP1() {
  fireEvent.keyDown(field(), { key: 'ArrowDown' })
  fireEvent.keyDown(field(), { key: 'ArrowDown' })
  expect(field().value).toBe('world')
  field().setSelectionRange(0, 0)
  fireEvent.keyDown(field(), { key: 'Backspace' })
  expect(field().value).toBe('world')
}

describe('ArrowLeft into a paragraph whose visible text is an extra run', () => {
  it('saves the visible text and lands on the same end after a refetch', async () => {
    const editAsync = vi.fn().mockResolvedValue({
      documentId: 'doc_1',
      versionId: 'ver_2',
      versionNumber: 2,
    })
    const refetched = multiParagraphModel([
      paragraph('p0', 'head'),
      paragraph('p1', 'world'),
      paragraph('p3', 'tail'),
    ])
    const view = mountWorkspace({
      models: { doc_1: joinModel(), doc_2: refetched },
      editAsync,
    })
    focusFirstParagraph()
    joinP2IntoP1()

    fireEvent.click(command('Save'))
    await waitFor(() => {
      expect(editAsync).toHaveBeenCalledTimes(1)
    })
    const payload = editAsync.mock.calls[0]?.[0] as {
      operations: Array<{ type: string; text?: string }>
    }
    const join = payload.operations.find(
      (op) => op.type === 'insert_paragraph_after',
    )
    expect(join?.text).toBe('world')

    rerenderWorkspace(view, 'doc_2')
    fireEvent.click(screen.getByText('head'))
    fireEvent.keyDown(field(), { key: 'ArrowDown' })
    field().setSelectionRange(0, 0)
    fireEvent.keyDown(field(), { key: 'ArrowDown' })
    field().setSelectionRange(0, 0)
    fireEvent.keyDown(field(), { key: 'ArrowLeft' })
    expect(field().value).toBe('world')
    expect(field().selectionStart).toBe(5)
  })
})
