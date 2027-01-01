import '@obiter/test-dom'
import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'
import type { DocumentEditOperation } from '@obiter/contracts'
import {
  mountWorkspace,
  multiParagraphModel,
  paragraph,
} from './docx-workspace-harness'
import { nativeSelect, placeCaret } from './paragraph-selection-harness'

function field(): HTMLTextAreaElement {
  const editor = screen.getByLabelText('Paragraph text')
  if (!(editor instanceof HTMLTextAreaElement)) {
    throw new Error('Paragraph field is missing.')
  }
  return editor
}

function paintedText(paragraphId: string): string {
  const root = document.querySelector(
    `[data-paragraph-id="${paragraphId}"] [data-paragraph-text]`,
  )
  if (!(root instanceof HTMLElement)) {
    throw new Error(`missing painted text for ${paragraphId}`)
  }
  const overlay = root.querySelector('[data-caret-run-overlay]')
  const source = overlay instanceof HTMLElement ? overlay : root
  return (source.textContent ?? '').replaceAll('\u00a0', '')
}

function runParts(paragraphId: string): string[] {
  const overlay = document.querySelector(
    `[data-paragraph-id="${paragraphId}"] [data-caret-run-overlay]`,
  )
  const root =
    overlay instanceof HTMLElement
      ? overlay
      : document.querySelector(
          `[data-paragraph-id="${paragraphId}"] [data-paragraph-text]`,
        )
  if (!(root instanceof HTMLElement)) return []
  return [...root.querySelectorAll('span.relative')].flatMap((span) => {
    const text = (span.textContent ?? '').replaceAll('\u00a0', '')
    return text.length > 0 ? [text] : []
  })
}

function saveOperations(editAsync: ReturnType<typeof vi.fn>) {
  const call = editAsync.mock.calls[0]?.[0] as
    { operations?: DocumentEditOperation[] } | undefined
  return call?.operations ?? []
}

function helloModel() {
  return multiParagraphModel([
    paragraph('p1', 'Hello'),
    paragraph('p2', 'tail'),
  ])
}

function focusHello() {
  fireEvent.click(screen.getByText('Hello'))
}

function typeHelloBang() {
  focusHello()
  fireEvent.change(field(), { target: { value: 'Hello!' } })
}

function boldFirstTwo() {
  nativeSelect(0, 2)
  fireEvent.click(screen.getByRole('button', { name: 'Bold' }))
}

function collapseSelection() {
  fireEvent.keyDown(field(), { key: 'Escape' })
}

describe('text draft and range emphasis share one string', () => {
  it('keeps paint, caret, click and save on Hello! after typing then partial bold', () => {
    const editAsync = vi.fn().mockResolvedValue({ versionId: 'ver_2' })
    mountWorkspace({ models: { doc_1: helloModel() }, editAsync })
    typeHelloBang()
    boldFirstTwo()

    expect(field().value).toBe('Hello!')
    expect(paintedText('p1')).toBe('Hello!')
    expect(paintedText('p1')).not.toBe('Hello!llo')
    const parts = runParts('p1')
    expect(parts.join('')).toBe('Hello!')
    expect(parts.includes('Hello!') && parts.join('').length > 6).toBe(false)
    expect(parts[0]).toBe('He')
    const bold = document.querySelector(
      '[data-paragraph-id="p1"] [data-caret-run-overlay] span',
    )
    if (!(bold instanceof HTMLElement))
      throw new Error('expected a painted run')
    expect(bold.style.fontWeight).toBe('700')

    collapseSelection()
    placeCaret(0)
    fireEvent.keyDown(field(), { key: 'ArrowDown' })
    expect(field().value).toBe('tail')
    field().setSelectionRange(0, 0)
    fireEvent.keyDown(field(), { key: 'ArrowLeft' })
    expect(field().value).toBe('Hello!')
    expect(field().selectionStart).toBe(6)

    clickPaintedEnd('p1')
    expect(field().value).toBe('Hello!')
    expect(field().selectionStart).toBe(6)

    fireEvent.change(field(), { target: { value: 'Hello!X' } })
    expect(field().value).toBe('Hello!X')
    expect(paintedText('p1')).toBe('Hello!X')

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(field().value).toBe('Hello!')
    expect(paintedText('p1')).toBe('Hello!')

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    const operations = saveOperations(editAsync)
    const text = operations.find((item) => item.type === 'replace_run_text')
    const emphasis = operations.find((item) => item.type === 'set_run_emphasis')
    expect(text).toMatchObject({ runId: 'p1-r', text: 'Hello!' })
    expect(emphasis).toMatchObject({
      paragraphId: 'p1',
      from: 0,
      to: 2,
      bold: true,
    })
  })

  it('undoes text and formatting independently without splitting the string', () => {
    mountWorkspace({ models: { doc_1: helloModel() } })
    typeHelloBang()
    boldFirstTwo()
    expect(paintedText('p1')).toBe('Hello!')
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(field().value).toBe('Hello!')
    expect(paintedText('p1')).toBe('Hello!')
    const bold = document.querySelector(
      '[data-paragraph-id="p1"] [data-caret-run-overlay] span',
    )
    if (!(bold instanceof HTMLElement))
      throw new Error('expected a painted run')
    expect(bold.style.fontWeight).not.toBe('700')
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(field().value).toBe('Hello')
    expect(paintedText('p1')).toBe('Hello')
  })
})

function clickPaintedEnd(paragraphId: string) {
  const paragraphEl = document.querySelector(
    `[data-paragraph-id="${paragraphId}"]`,
  )
  if (!(paragraphEl instanceof HTMLElement)) {
    throw new Error(`missing paragraph ${paragraphId}`)
  }
  const textRoot = paragraphEl.querySelector('[data-paragraph-text]')
  if (!(textRoot instanceof HTMLElement)) {
    throw new Error('missing text root')
  }
  const walker = document.createTreeWalker(textRoot, NodeFilter.SHOW_TEXT)
  let last: Text | null = null
  let current = walker.nextNode()
  while (current) {
    if (current instanceof Text && (current.textContent ?? '').length > 0) {
      last = current
    }
    current = walker.nextNode()
  }
  if (!last) throw new Error('missing painted text node')
  const original = document.caretPositionFromPoint
  Object.assign(document, {
    caretPositionFromPoint: () => ({ offsetNode: last, offset: last.length }),
  })
  fireEvent.mouseDown(paragraphEl, { clientX: 8, clientY: 8 })
  fireEvent.click(paragraphEl, { clientX: 8, clientY: 8 })
  Object.assign(document, { caretPositionFromPoint: original })
}
