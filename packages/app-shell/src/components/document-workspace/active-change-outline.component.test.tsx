import '@obiter/test-dom'
import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'bun:test'
import { ActiveChangeOutline } from './active-change-outline'

function rect(left: number, top: number, width: number, height: number) {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect
}

const originalRect = HTMLElement.prototype.getBoundingClientRect
const originalRects = Element.prototype.getClientRects

function mockGeometry(spanTop: number) {
  HTMLElement.prototype.getBoundingClientRect = function () {
    if (this.classList.contains('host')) return rect(0, 0, 800, 600)
    if (this.hasAttribute('data-document-desk')) return rect(0, 40, 600, 560)
    if (this.classList.contains('srp-active-changes')) {
      const left = Number.parseFloat(this.style.left) || 0
      const top = Number.parseFloat(this.style.top) || 0
      const width =
        Number.parseFloat(this.style.width) || rect(0, 0, 0, 0).width
      const height =
        Number.parseFloat(this.style.height) || rect(0, 0, 0, 0).height
      return rect(left, top, width, height)
    }
    return rect(0, 0, 0, 0)
  }
  Element.prototype.getClientRects = function () {
    if (
      this instanceof HTMLElement &&
      this.hasAttribute('data-inline-change') &&
      this.getAttribute('aria-current') === 'true'
    )
      return [rect(100, spanTop, 80, 16)] as unknown as DOMRectList
    return [] as unknown as DOMRectList
  }
}

function Host({ ids }: { ids: string[] }) {
  return (
    <div className="host">
      <div data-document-desk>
        <div data-scribo-editor>
          <span data-inline-change="a" aria-current="true">
            30
          </span>
        </div>
      </div>
      <ActiveChangeOutline activeChangeIds={ids} />
    </div>
  )
}

afterEach(() => {
  cleanup()
  HTMLElement.prototype.getBoundingClientRect = originalRect
  Element.prototype.getClientRects = originalRects
})

describe('ActiveChangeOutline', () => {
  it('does no observer work when nothing is selected, draws when selected and removes when cleared', async () => {
    mockGeometry(100)
    const originalObserve = MutationObserver.prototype.observe
    let observes = 0
    MutationObserver.prototype.observe = function (
      this: MutationObserver,
      ...args: Parameters<MutationObserver['observe']>
    ) {
      observes += 1
      return originalObserve.apply(this, args)
    }
    try {
      const { container, rerender } = render(<Host ids={[]} />)
      expect(
        container.querySelectorAll('.srp-active-change-outline'),
      ).toHaveLength(0)
      expect(observes).toBe(0)
      rerender(<Host ids={['a']} />)
      await waitFor(() =>
        expect(
          container.querySelectorAll('.srp-active-change-outline'),
        ).toHaveLength(1),
      )
      expect(observes).toBeGreaterThan(0)
      rerender(<Host ids={[]} />)
      await waitFor(() =>
        expect(
          container.querySelectorAll('.srp-active-change-outline'),
        ).toHaveLength(0),
      )
    } finally {
      MutationObserver.prototype.observe = originalObserve
    }
  })

  it('clips the outline layer to the page area and follows a replaced editor', async () => {
    mockGeometry(20)
    const { container, rerender } = render(<Host ids={['a']} />)
    await waitFor(() =>
      expect(container.querySelector('.srp-active-changes')).not.toBeNull(),
    )
    expect(
      container.querySelectorAll('.srp-active-change-outline'),
    ).toHaveLength(0)
    mockGeometry(120)
    rerender(
      <div className="host">
        <div data-document-desk>
          <div data-scribo-editor>
            <span data-inline-change="a" aria-current="true">
              30
            </span>
          </div>
        </div>
        <ActiveChangeOutline activeChangeIds={['a']} />
      </div>,
    )
    await waitFor(() =>
      expect(
        container.querySelectorAll('.srp-active-change-outline'),
      ).toHaveLength(1),
    )
    const layer = container.querySelector<HTMLElement>('.srp-active-changes')
    expect(layer?.style.top).toBe('40px')
    expect(layer?.style.height).toBe('560px')
  })
})
