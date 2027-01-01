import '@obiter/test-dom'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'
import {
  mountWorkspace,
  multiParagraphModel,
  paragraph,
  tabledBodyModel,
  commandPrefix,
} from './docx-workspace-harness'

import {
  bodyField,
  clickParagraph,
  nativeSelect,
} from './paragraph-selection-harness'

function model() {
  return multiParagraphModel([
    paragraph('p1', 'Hello'),
    paragraph('p2', 'tail'),
  ])
}

function stubClipboard(
  overrides: {
    writeText?: (text: string) => Promise<void>
    readText?: () => Promise<string>
  } = {},
) {
  const writeText = overrides.writeText ?? vi.fn().mockResolvedValue(undefined)
  const readText = overrides.readText ?? vi.fn().mockResolvedValue('')
  Object.defineProperty(window.navigator, 'clipboard', {
    configurable: true,
    value: { writeText, readText },
  })
  return { writeText, readText }
}

function control(prefix: string): HTMLButtonElement {
  const button = commandPrefix(prefix)
  if (!(button instanceof HTMLButtonElement)) throw new Error(`no ${prefix}`)
  return button
}

function renderedParagraphIds(): string[] {
  return [
    ...new Set(
      [...document.querySelectorAll('[data-paragraph-id]')].map(
        (node) => node.getAttribute('data-paragraph-id') ?? '',
      ),
    ),
  ]
}

function pendingField(): HTMLTextAreaElement {
  const node = screen.getByLabelText('Pending paragraph text')
  if (!(node instanceof HTMLTextAreaElement)) {
    throw new Error('expected a pending insert editor')
  }
  return node
}

function pendingFields(): HTMLTextAreaElement[] {
  return screen.getAllByLabelText('Pending paragraph text').map((node) => {
    if (!(node instanceof HTMLTextAreaElement)) {
      throw new Error('expected a pending insert editor')
    }
    return node
  })
}

describe('the clipboard ribbon controls', () => {
  it('cuts the selection and reverses it in one undo step', async () => {
    const { writeText } = stubClipboard()
    mountWorkspace({ models: { doc_1: model() } })
    clickParagraph('p1')
    nativeSelect(1, 3)

    fireEvent.click(control('Cut'))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('el'))
    await waitFor(() => expect(bodyField().value).toBe('Hlo'))

    fireEvent.click(control('Undo'))
    expect(bodyField().value).toBe('Hello')
  })

  it('pastes multiple paragraphs as one undo step', async () => {
    stubClipboard({ readText: vi.fn().mockResolvedValue('A\nB') })
    mountWorkspace({ models: { doc_1: model() } })
    clickParagraph('p1')
    nativeSelect(5, 5)

    fireEvent.click(control('Paste'))
    await waitFor(() => expect(renderedParagraphIds()).toHaveLength(3))
    expect(pendingField().value).toBe('B')

    fireEvent.click(control('Undo'))
    expect(renderedParagraphIds()).toHaveLength(2)
    expect(screen.queryByLabelText('Pending paragraph text')).toBeNull()
    await waitFor(() => expect(bodyField().value).toBe('Hello'))
  })

  it('splits a native multi-paragraph paste inside a pending insert', async () => {
    mountWorkspace({ models: { doc_1: model() } })
    clickParagraph('p1')
    fireEvent.click(control('Insert paragraph'))
    const pending = pendingField()
    await waitFor(() => expect(document.activeElement).toBe(pending))

    fireEvent.paste(pending, {
      clipboardData: { getData: () => 'A\nB' },
    })

    await waitFor(() => expect(renderedParagraphIds()).toHaveLength(4))
    expect(pendingFields().map((field) => field.value)).toEqual(['A', 'B'])

    fireEvent.click(control('Undo'))
    expect(renderedParagraphIds()).toHaveLength(3)
    expect(screen.getAllByLabelText('Pending paragraph text')).toHaveLength(1)
  })

  it('does not treat a stale selection as live when pasting into a pending insert', async () => {
    stubClipboard({ readText: vi.fn().mockResolvedValue('Z') })
    mountWorkspace({ models: { doc_1: model() } })
    clickParagraph('p1')
    fireEvent.click(control('Insert paragraph'))
    fireEvent.change(pendingField(), { target: { value: 'ab' } })

    clickParagraph('p1')
    nativeSelect(1, 4)
    fireEvent.click(pendingField())

    fireEvent.click(control('Paste'))
    await waitFor(() => expect(pendingField().value).toBe('abZ'))
  })

  it('drops onto an unfocused pending insert, not the live selection', async () => {
    mountWorkspace({ models: { doc_1: model() } })
    clickParagraph('p1')
    fireEvent.click(control('Insert paragraph'))
    clickParagraph('p1')
    nativeSelect(1, 4)

    fireEvent.drop(pendingField(), { dataTransfer: { getData: () => 'Z' } })

    await waitFor(() => expect(pendingField().value).toBe('Z'))
    expect(
      document.querySelector('[data-paragraph-id="p1"]')?.textContent ?? '',
    ).toContain('Hello')
  })

  it('keeps each pasted line as a line break inside a table cell', async () => {
    stubClipboard({ readText: vi.fn().mockResolvedValue('A\nB') })
    mountWorkspace({ models: { doc_1: tabledBodyModel() } })
    clickParagraph('para-w14-CELL0001')
    const before = renderedParagraphIds().length

    fireEvent.click(control('Paste'))
    await waitFor(() => {
      const cell = document.querySelector(
        '[data-paragraph-id="para-w14-CELL0001"] textarea',
      )
      expect(cell instanceof HTMLTextAreaElement ? cell.value : '').toContain(
        'A\nB',
      )
    })
    expect(renderedParagraphIds()).toHaveLength(before)
  })
})
