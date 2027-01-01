import '@obiter/test-dom'
import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'
import {
  mountWorkspace,
  multiParagraphModel,
  paragraph,
} from './docx-workspace-harness'
import {
  bodyField,
  clickParagraph,
  placeCaret,
  selectedText,
  selectionStatus,
} from './paragraph-selection-harness'

const defaultModel = () =>
  multiParagraphModel([
    paragraph('p1', 'Alpha'),
    paragraph('p2', 'Bravo'),
    paragraph('p3', 'Charlie'),
  ])

function mount(model = defaultModel()) {
  const editAsync = vi.fn()
  mountWorkspace({ models: { doc_1: model }, editAsync })
  return { editAsync }
}

function shiftKey(
  key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown',
  options: { ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean } = {},
) {
  const field = bodyField()
  const notPrevented = fireEvent.keyDown(field, {
    key,
    shiftKey: true,
    ...options,
  })
  return { field, notPrevented }
}

function plainKey(
  key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Escape',
) {
  const field = bodyField()
  const notPrevented = fireEvent.keyDown(field, { key })
  return { field, notPrevented }
}

describe('extending a selection across a paragraph boundary', () => {
  it('extends right from the end of a paragraph into the next', () => {
    mount()
    clickParagraph('p1')
    placeCaret(5)
    const { notPrevented } = shiftKey('ArrowRight')
    expect(notPrevented).toBe(false)
    expect(bodyField().value).toBe('Bravo')
    expect(bodyField().selectionEnd).toBe(0)
    expect(selectionStatus()).toMatch(/2 paragraphs selected/)
  })
})

describe('select all and platform modifiers', () => {
  it('selects the whole body on Ctrl+A', () => {
    mount()
    clickParagraph('p2')
    placeCaret(1)
    const notPrevented = fireEvent.keyDown(bodyField(), {
      key: 'a',
      ctrlKey: true,
    })
    expect(notPrevented).toBe(false)
    expect(selectionStatus()).toMatch(/3 paragraphs selected/)
    expect(selectedText('p1')).toBe('Alpha')
    expect(selectedText('p2')).toBe('Bravo')
    expect(selectedText('p3')).toBe('Charlie')
  })
})

describe('Escape leaves the paragraph', () => {
  it('keeps an unsaved edit when it leaves the paragraph', () => {
    mount()
    clickParagraph('p1')
    placeCaret(5)
    fireEvent.change(bodyField(), { target: { value: 'Alpha!' } })
    plainKey('Escape')
    expect(screen.queryByLabelText('Paragraph text')).toBeNull()
    clickParagraph('p1')
    expect(bodyField().value).toBe('Alpha!')
  })
})
