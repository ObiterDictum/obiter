import '@obiter/test-dom'
import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'
import { openRibbonTab } from './editor-test-commands'
import {
  mountWorkspace,
  multiParagraphModel,
  paragraph,
  selectBodyParagraph,
  command,
} from './docx-workspace-harness'

describe('DocxWorkspace print', () => {
  it('prints the on-screen state, including unsaved and pending text', () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    const editAsync = vi.fn()
    mountWorkspace({
      editAsync,
      models: {
        doc_1: multiParagraphModel([
          paragraph('p1', 'Alpha'),
          paragraph('p2', 'Omega'),
        ]),
      },
    })
    selectBodyParagraph('Alpha')

    const editor = screen.getByLabelText('Paragraph text')
    fireEvent.change(editor, { target: { value: 'Alpha edited' } })
    expect(
      document.querySelector('[data-caret-run-overlay]')?.textContent,
    ).toContain('Alpha edited')

    editor.focus()
    fireEvent.keyDown(editor, { key: 'Enter' })
    fireEvent.change(screen.getByLabelText('Pending paragraph text'), {
      target: { value: 'Inserted paragraph' },
    })

    openRibbonTab('Review')
    fireEvent.click(command('Print'))

    expect(print).toHaveBeenCalledTimes(1)
    expect(
      document.querySelector('[data-document-desk]')?.textContent,
    ).toContain('Alpha edited')
    expect(
      document.querySelector('[data-document-desk]')?.textContent,
    ).toContain('Inserted paragraph')
    expect(editAsync).not.toHaveBeenCalled()
    expect(
      screen.getByLabelText<HTMLTextAreaElement>('Pending paragraph text')
        .value,
    ).toBe('Inserted paragraph')
    print.mockRestore()
  })
})
