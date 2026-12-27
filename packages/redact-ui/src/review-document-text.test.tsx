import '@obiter/test-dom'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'bun:test'
import type { RedactionSpan } from '@obiter/redaction-policy'
import { HighlightedText } from './review-document-text'
import type { RedactionRun } from './types'

const TEXT = 'Write to Jane Sample at 14 Elm Road by Friday.'

function item(
  id: string,
  text: string,
  category: RedactionSpan['category'],
  source = TEXT,
): RedactionSpan {
  const start = source.indexOf(text)
  return {
    id,
    start,
    end: start + text.length,
    text,
    category,
    source: 'rampart_model',
    confidence: 'high',
    suggestion: 'redact',
  }
}

const decided = {
  decidedBy: 'usr_me',
  decidedAt: '2026-12-27T00:00:00.000Z',
}
const accepted = { ...decided, decision: 'accept' } as const

function Review({
  spans,
  decisions = {},
  text = TEXT,
}: {
  text?: string
  spans: RedactionSpan[]
  decisions?: RedactionRun['decisions']
}) {
  const [selected, setSelected] = useState<string | null>(null)
  return (
    <>
      <HighlightedText
        text={text}
        run={{ spans, decisions }}
        selectedId={selected}
        onSelect={setSelected}
      />
      <output>{selected}</output>
    </>
  )
}

function shownText() {
  const article = screen.getByRole('article').cloneNode(true)
  if (!(article instanceof HTMLElement)) throw new Error('missing article')
  for (const hidden of article.querySelectorAll('.sr-only')) hidden.remove()
  return article.textContent
}

const marks = () => within(screen.getByRole('article')).getAllByRole('button')
const names = () => marks().map((mark) => mark.textContent)

describe('review text marks', () => {
  it('keeps one button for an item that stands alone', () => {
    render(<Review spans={[item('name', 'Jane Sample', 'person_name')]} />)
    expect(names()).toEqual(['Jane Sample, Person name'])
    expect(shownText()).toBe(TEXT)
  })

  it('marks both items where they partly overlap', () => {
    render(
      <Review
        spans={[
          item('address', 'Sample at 14 Elm Road', 'address'),
          item('name', 'Jane Sample', 'person_name'),
        ]}
      />,
    )
    expect(names()).toEqual([
      'Jane , Person name: Jane Sample',
      'Sample, Person name: Jane Sample, overlaps Address: Sample at 14 Elm Road',
      ' at 14 Elm Road, Address: Sample at 14 Elm Road',
    ])
    expect(marks().map((mark) => mark.className.includes('double'))).toEqual([
      false,
      true,
      false,
    ])
    expect(shownText()).toBe(TEXT)
  })

  it('marks an item inside another and one with the same range', () => {
    render(
      <Review
        spans={[
          item('outer', 'Jane Sample at 14 Elm Road', 'address'),
          item('inner', '14 Elm Road', 'case_reference'),
          item('same', '14 Elm Road', 'organisation_name'),
        ]}
      />,
    )
    const reached = new Set<string | null>()
    for (let press = 0; press < 3; press += 1) {
      fireEvent.click(marks()[1]!)
      reached.add(screen.getByRole('status').textContent)
      expect(marks()[1]?.getAttribute('aria-pressed')).toBe('true')
    }
    expect(reached).toEqual(new Set(['outer', 'inner', 'same']))
    expect(shownText()).toBe(TEXT)
  })

  it('shows every segment of the selected item as pressed', () => {
    render(
      <Review
        spans={[
          item('name', 'Jane Sample', 'person_name'),
          item('address', 'Sample at 14 Elm Road', 'address'),
        ]}
      />,
    )
    fireEvent.click(marks()[2]!)
    expect(marks().map((mark) => mark.getAttribute('aria-pressed'))).toEqual([
      'false',
      'true',
      'true',
    ])
    expect(marks()[1]?.dataset.spanId).toBe('address')
  })

  it('puts an undecided item in front of a decided one', () => {
    render(
      <Review
        spans={[
          item('name', 'Jane Sample', 'person_name'),
          item('address', 'Jane Sample at 14 Elm Road', 'address'),
        ]}
        decisions={{ name: accepted }}
      />,
    )
    expect(marks()[0]?.dataset.spanId).toBe('address')
    expect(marks()[0]?.className).toContain('inset-ring-warning')
  })

  it('puts an item that hides text in front of a shorter one kept visible', () => {
    render(
      <Review
        spans={[
          item('name', 'Jane Sample', 'person_name'),
          item('address', 'Jane Sample at 14 Elm Road', 'address'),
        ]}
        decisions={{
          name: { ...decided, decision: 'reject' },
          address: { ...decided, decision: 'pseudonymise' },
        }}
      />,
    )
    expect(marks()[0]?.dataset.spanId).toBe('address')
    expect(marks()[0]?.className).not.toContain('opacity-55')
  })

  it('shows the selected ring on an item that still needs a decision', () => {
    render(<Review spans={[item('name', 'Jane Sample', 'person_name')]} />)
    fireEvent.click(marks()[0]!)
    expect(marks()[0]?.className).toContain('inset-ring-ring')
    expect(marks()[0]?.className).not.toContain('inset-ring-warning')
  })

  it('leaves line breaks outside the marks', () => {
    const text = 'Cross: Peter\nPaul Street\nLondon stop.'
    render(
      <Review
        text={text}
        spans={[
          item('address', 'Peter\nPaul Street\nLondon', 'address', text),
          item('name', 'Paul', 'person_name', text),
        ]}
      />,
    )
    expect(marks().map((mark) => mark.firstChild?.textContent)).toEqual([
      'Peter',
      'Paul',
      ' Street',
      'London',
    ])
    expect(shownText()).toBe(text)
  })

  it('takes line breaks from the document when an item has other text', () => {
    const text = 'Cross: Peter\nPaul Street\nLondon stop.'
    const address = item(
      'address',
      'Peter\nPaul Street\nLondon',
      'address',
      text,
    )
    render(
      <Review
        text={text}
        spans={[
          { ...address, text: 'Paul Street\nLondon' },
          item('name', 'Paul', 'person_name', text),
        ]}
      />,
    )
    expect(marks().map((mark) => mark.firstChild?.textContent)).toEqual([
      'Peter',
      'Paul',
      ' Street',
      'London',
    ])
    expect(shownText()).toBe(text)
  })
})
