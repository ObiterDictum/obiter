import '@obiter/test-dom'
import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import {
  mountWorkspace,
  multiParagraphModel,
  paragraph,
} from './docx-workspace-harness'
import {
  bodyField,
  clickParagraph,
  nativeSelect,
} from './paragraph-selection-harness'

function helloModel() {
  return multiParagraphModel([
    paragraph('p1', 'Hello'),
    paragraph('p2', 'tail'),
  ])
}

function control(name: string): HTMLButtonElement {
  const button = screen.queryByRole('button', { name })
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error(`missing ${name} control`)
  }
  return button
}

function pressed(name: string): string | null {
  return control(name).getAttribute('aria-pressed')
}

function paintedSpans(paragraphId: string): HTMLElement[] {
  const root = document.querySelector(
    `[data-paragraph-id="${paragraphId}"] [data-paragraph-text]`,
  )
  if (!(root instanceof HTMLElement)) {
    throw new Error(`missing painted text for ${paragraphId}`)
  }
  const overlay = root.querySelector('[data-caret-run-overlay]')
  const scope = overlay instanceof HTMLElement ? overlay : root
  return [...scope.querySelectorAll('span.relative')].filter(
    (span): span is HTMLElement => span instanceof HTMLElement,
  )
}

function spanOf(paragraphId: string, text: string): HTMLElement | undefined {
  return paintedSpans(paragraphId).find(
    (span) => (span.textContent ?? '') === text,
  )
}

function weightOf(paragraphId: string, text: string): string | undefined {
  return spanOf(paragraphId, text)?.style.fontWeight
}

function paintedText(paragraphId: string): string {
  return paintedSpans(paragraphId)
    .map((span) => span.textContent ?? '')
    .join('')
}

function typeHelloBang() {
  clickParagraph('p1')
  fireEvent.change(bodyField(), { target: { value: 'Hello!' } })
}

describe('toolbar state reads the effective paragraph', () => {
  it('reads the projected state after a text edit follows the formatting', () => {
    mountWorkspace({ models: { doc_1: helloModel() } })
    clickParagraph('p1')
    nativeSelect(0, 2)
    fireEvent.click(control('Bold'))

    fireEvent.keyDown(bodyField(), { key: 'Escape' })
    nativeSelect(5, 5)
    fireEvent.change(bodyField(), { target: { value: 'Hello!' } })
    expect(paintedText('p1')).toBe('Hello!')

    nativeSelect(0, 2)
    expect(pressed('Bold')).toBe('true')
    expect(weightOf('p1', 'He')).toBe('700')
  })

  it('keeps bold and italic buttons independent over the same unsaved range', () => {
    mountWorkspace({ models: { doc_1: helloModel() } })
    typeHelloBang()
    nativeSelect(5, 6)

    fireEvent.click(control('Bold'))
    fireEvent.click(control('Italic'))
    expect(pressed('Bold')).toBe('true')
    expect(pressed('Italic')).toBe('true')
    const bang = spanOf('p1', '!')
    if (!bang) throw new Error('expected the painted unsaved character')
    expect(bang.style.fontWeight).toBe('700')
    expect(bang.style.fontStyle).toBe('italic')

    fireEvent.click(control('Bold'))
    expect(pressed('Bold')).toBe('false')
    expect(pressed('Italic')).toBe('true')
    expect(bang.style.fontWeight).not.toBe('700')
    expect(bang.style.fontStyle).toBe('italic')
  })
})
