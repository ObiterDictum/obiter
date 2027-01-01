import '@obiter/test-dom'
import { afterEach, expect, it, mock } from 'bun:test'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { ToastProvider, Toaster } from '@obiter/ui'
import { JudgmentReaderTools } from './JudgmentReaderTools'
import { JudgmentParagraphActions } from './JudgmentParagraphActions'
import { readJudgmentSelection } from './judgment-selection'

afterEach(() => {
  cleanup()
  window.history.replaceState(null, '', '/')
  window.getSelection()?.removeAllRanges()
})
function setup() {
  return render(
    <ToastProvider>
      <Toaster />
      <JudgmentReaderTools
        name="A v B"
        citation="[2012] UKSC 19"
        clearSearch={() => {}}
      >
        <article>
          <p id="para-136" data-court-paragraph="136" tabIndex={-1}>
            <JudgmentParagraphActions
              number={136}
              text="First paragraph"
              name="A v B"
              citation="[2012] UKSC 19"
            />
            <span>First paragraph</span>
          </p>
          <span id="page-47" tabIndex={-1}>
            Page 47
          </span>
          <p id="para-137" data-court-paragraph="137" tabIndex={-1}>
            Last paragraph
          </p>
        </article>
      </JudgmentReaderTools>
    </ToastProvider>,
  )
}
for (const [label, expected] of [
  ['Copy with citation', 'First paragraph\nA v B [2012] UKSC 19 [136]'],
  ['Copy citation', 'A v B [2012] UKSC 19 [136]'],
  ['Copy link', `${window.location.href.split('#')[0]}#para-136`],
]) {
  it(`${label} writes the expected clipboard payload`, async () => {
    const writeText = mock(async () => {})
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    setup()
    fireEvent.click(
      screen.getByRole('button', { name: 'Paragraph 136 actions' }),
    )
    fireEvent.click(await screen.findByRole('menuitem', { name: label }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expected))
    await screen.findByText('Copied')
  })
}

it('keeps a sub-item label in a copied quote and cites the court paragraph it belongs to', () => {
  const { container } = render(
    <article>
      <p data-court-paragraph="2">
        <span data-paragraph-gutter>
          <button>2</button>
        </span>
        <span data-body>In the following order:</span>
      </p>
      <p data-court-paragraph="2">
        <span data-paragraph-gutter>
          <span data-quote-label="(1)">(1)</span>
        </span>
        <span data-body>General introduction.</span>
      </p>
    </article>,
  )
  const bodies = container.querySelectorAll('[data-body]')
  const first = bodies[0]?.firstChild
  const last = bodies[1]?.firstChild
  if (!first || !last) throw new Error('Missing fixture')
  const range = document.createRange()
  range.setStart(first, 7)
  range.setEnd(last, 7)
  range.getBoundingClientRect = () => new DOMRect(10, 10, 100, 20)
  window.getSelection()?.addRange(range)
  const quote = readJudgmentSelection(container)
  expect(quote?.text).toBe('following order:\n\n(1) General')
  expect([quote?.first, quote?.last]).toEqual([2, 2])
})

it('does not offer a quote when the selection starts inside a footnote', () => {
  const { container } = render(
    <article>
      <div data-court-paragraph="1">
        <details data-judgment-note open>
          <summary>1</summary>
          <span>Separate note</span>
        </details>
        <span data-source-text>Judgment text</span>
      </div>
    </article>,
  )
  const note = container.querySelector('details span')?.firstChild
  const source = container.querySelector('[data-source-text]')?.firstChild
  if (!note || !source) throw new Error('Missing fixture')
  const range = document.createRange()
  range.setStart(note, 0)
  range.setEnd(source, 8)
  window.getSelection()?.addRange(range)
  expect(readJudgmentSelection(container)).toBeNull()
})
