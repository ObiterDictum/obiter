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
})
