import '@obiter/test-dom'
import { fireEvent } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'
import {
  command,
  mountWorkspace,
  multiParagraphModel,
  paragraph,
} from './docx-workspace-harness'
import {
  bodyField,
  clickParagraph,
  placeCaret,
} from './paragraph-selection-harness'

const paragraphModel = () =>
  multiParagraphModel([paragraph('p1', 'Alpha'), paragraph('p2', 'Bravo')])

function mount(model = paragraphModel()) {
  const editAsync = vi.fn().mockResolvedValue({ versionId: 'ver_2' })
  mountWorkspace({ models: { doc_1: model }, editAsync })
  return { editAsync }
}

function saveOperations(editAsync: ReturnType<typeof vi.fn>) {
  const call = editAsync.mock.calls[0]?.[0] as
    { operations?: Array<Record<string, unknown>> } | undefined
  return call?.operations ?? []
}

function save() {
  fireEvent.click(command('Save'))
}

function tab(options: { shiftKey?: boolean } = {}) {
  return fireEvent.keyDown(bodyField(), { key: 'Tab', ...options })
}

describe('Tab in body text', () => {
  it('inserts a tab at the caret and saves it inside the run', () => {
    const { editAsync } = mount()
    clickParagraph('p1')
    placeCaret(2)
    expect(tab()).toBe(false)
    expect(bodyField().value).toBe('Al\tpha')
    expect(bodyField().selectionStart).toBe(3)
    save()
    expect(saveOperations(editAsync)).toEqual([
      { type: 'replace_run_text', runId: 'p1-r', text: 'Al\tpha' },
    ])
  })
})
