import '@obiter/test-dom'
import { act, fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import { REVIEW_PRINT_NOTICE } from './review-print-guard'
import { renderRun } from './review.test-fixture'

function findPrintStatus() {
  return (
    screen
      .queryAllByRole('status')
      .find(
        (element) =>
          element.getAttribute('aria-live') === 'polite' &&
          element.textContent?.includes(REVIEW_PRINT_NOTICE),
      ) ?? null
  )
}

describe('redaction review print protection', () => {
  it('marks the active review screen and includes a screen-hidden print notice', () => {
    renderRun()
    const root = document.querySelector('[data-redact-review]')
    expect(root).not.toBeNull()
    const notice = root?.querySelector('[data-redact-print-notice]')
    expect(notice).not.toBeNull()
    expect(notice?.className).toContain('hidden')
    expect(notice?.textContent).toContain('Finalise the redaction')
    expect(notice?.textContent).toContain('Print PDF')
  })

  it('intercepts Ctrl+P and Cmd+P on the active review screen and announces a dismissible notice', () => {
    renderRun()

    const ctrlP = new KeyboardEvent('keydown', {
      key: 'p',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    })
    act(() => {
      window.dispatchEvent(ctrlP)
    })
    expect(ctrlP.defaultPrevented).toBe(true)

    expect(findPrintStatus()).not.toBeNull()

    fireEvent.click(
      screen.getByRole('button', { name: 'Dismiss print notice' }),
    )
    expect(findPrintStatus()).toBeNull()

    const cmdP = new KeyboardEvent('keydown', {
      key: 'P',
      metaKey: true,
      bubbles: true,
      cancelable: true,
    })
    act(() => {
      window.dispatchEvent(cmdP)
    })
    expect(cmdP.defaultPrevented).toBe(true)
    expect(findPrintStatus()).not.toBeNull()
  })
})
