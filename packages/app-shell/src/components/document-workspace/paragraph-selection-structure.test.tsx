import '@obiter/test-dom'
import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'
import { mountWorkspace, tabledBodyModel } from './docx-workspace-harness'
import {
  bodyField,
  clickParagraph,
  placeCaret,
  selectedMarkCount,
  selectionStatus,
} from './paragraph-selection-harness'

function mount(model = tabledBodyModel()) {
  const editAsync = vi.fn()
  mountWorkspace({ models: { doc_1: model }, editAsync })
  return { editAsync }
}

describe('select all with a table in the body', () => {
  it('refuses instead of bridging the cells', () => {
    mount()
    clickParagraph('p1')
    placeCaret(2)
    const notPrevented = fireEvent.keyDown(bodyField(), {
      key: 'a',
      ctrlKey: true,
    })
    expect(notPrevented).toBe(false)
    expect(selectionStatus()).toMatch(/cannot cross a table/)
    expect(selectedMarkCount()).toBe(0)
  })
})

describe('a single caret at a table boundary', () => {
  function save() {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  }

  it('refuses Delete at the end of the body paragraph before the table', () => {
    const { editAsync } = mount()
    clickParagraph('p1')
    placeCaret(5)
    const notPrevented = fireEvent.keyDown(bodyField(), { key: 'Delete' })
    expect(notPrevented).toBe(false)
    expect(selectionStatus()).toMatch(/cannot cross a table/)
    expect(bodyField().value).toBe('Alpha')
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty(
      'disabled',
      true,
    )
    save()
    expect(editAsync).not.toHaveBeenCalled()
  })

  it('refuses Backspace at the start of the body paragraph after the table', () => {
    const { editAsync } = mount()
    clickParagraph('p4')
    placeCaret(0)
    const notPrevented = fireEvent.keyDown(bodyField(), { key: 'Backspace' })
    expect(notPrevented).toBe(false)
    expect(selectionStatus()).toMatch(/cannot cross a table/)
    expect(bodyField().value).toBe('Delta')
    save()
    expect(editAsync).not.toHaveBeenCalled()
  })
})
