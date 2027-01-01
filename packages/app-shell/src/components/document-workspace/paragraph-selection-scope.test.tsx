import '@obiter/test-dom'
import { fireEvent } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'
import {
  mountWorkspace,
  multiParagraphModel,
  paragraph,
  rerenderWorkspace,
} from './docx-workspace-harness'

import {
  bodyField,
  clickParagraph,
  nativeSelect,
  selectedText,
  selectionStatus,
} from './paragraph-selection-harness'

function model() {
  return multiParagraphModel([
    paragraph('p1', 'Alpha'),
    paragraph('p2', 'Bravo'),
    paragraph('p3', 'Charlie'),
  ])
}

function selectAcrossBoundary() {
  clickParagraph('p1')
  nativeSelect(4, 5)
  fireEvent.keyDown(bodyField(), { key: 'ArrowRight', shiftKey: true })
  fireEvent.keyDown(bodyField(), { key: 'ArrowRight', shiftKey: true })
  fireEvent.keyDown(bodyField(), { key: 'ArrowRight', shiftKey: true })
  expect(selectionStatus()).toMatch(/2 paragraphs selected/)
}

describe('selection scope', () => {
  it('drops the selection when another document is opened', () => {
    const models = {
      doc_1: model(),
      doc_2: multiParagraphModel([
        paragraph('q1', 'Delta'),
        paragraph('q2', 'Echo'),
      ]),
    }
    const editAsync = vi.fn()
    const view = mountWorkspace({ models, editAsync })
    selectAcrossBoundary()

    rerenderWorkspace(view, 'doc_2')
    expect(selectionStatus()).toBe('')
    expect(document.querySelectorAll('[data-selected-text]')).toHaveLength(0)
    expect(selectedText('q1')).toBe('')
    expect(editAsync).not.toHaveBeenCalled()
  })
})
