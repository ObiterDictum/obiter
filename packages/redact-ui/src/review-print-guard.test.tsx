import '@obiter/test-dom'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import { REVIEW_PRINT_NOTICE } from './review-print-guard'
import {
  decidedRun,
  hooks,
  onOpenRun,
  RedactionReviewView,
  renderRun,
} from './review.test-fixture'

const printCss = readFileSync(
  resolve(import.meta.dir, '../../ui/src/print.css'),
  'utf8',
)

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

  it('does not intercept modified command chords such as Ctrl+Shift+P or Ctrl+Alt+P', () => {
    renderRun()

    for (const init of [
      { key: 'p', ctrlKey: true, shiftKey: true },
      { key: 'p', metaKey: true, shiftKey: true },
      { key: 'p', ctrlKey: true, altKey: true },
    ]) {
      const event = new KeyboardEvent('keydown', {
        ...init,
        bubbles: true,
        cancelable: true,
      })
      act(() => {
        window.dispatchEvent(event)
      })
      expect(event.defaultPrevented).toBe(false)
    }

    expect(findPrintStatus()).toBeNull()
  })

  it('does not block printing or render the review marker on finalised, detecting, or failed states', () => {
    for (const status of ['finalized', 'detecting', 'failed'] as const) {
      hooks.useRedactionRun.mockReturnValue({
        isPending: false,
        data: {
          ...decidedRun,
          status,
          matterId: 'mat_1',
          documentId: 'doc_1',
        },
      })
      const view = render(
        <QueryClientProvider client={new QueryClient()}>
          <RedactionReviewView runId="red_1" onOpenRun={onOpenRun} />
        </QueryClientProvider>,
      )
      expect(document.querySelector('[data-redact-review]')).toBeNull()

      const event = new KeyboardEvent('keydown', {
        key: 'p',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
      act(() => {
        window.dispatchEvent(event)
      })
      expect(event.defaultPrevented).toBe(false)
      view.unmount()
    }
  })

  it('scopes review print rules to body:has([data-redact-review]) without altering document desk rules', () => {
    expect(printCss).toContain('body:has([data-document-desk])')
    expect(printCss).toContain('body:has([data-redact-review]) *')
    expect(printCss).toContain(
      '[data-redact-review]\n    > :not([data-redact-print-notice])',
    )
    expect(printCss).toContain(
      'body:has([data-redact-review]) [data-redact-print-notice]',
    )
  })
})
