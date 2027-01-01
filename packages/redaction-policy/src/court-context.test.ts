import { describe, expect, it } from 'bun:test'

import { suppressCourtContextSpans } from './court-context'
import type { RedactionSpan, SpanCategory } from './types'

function span(
  text: string,
  start: number,
  end: number,
  category: SpanCategory,
): RedactionSpan {
  return {
    id: `${category}-${start}`,
    start,
    end,
    text: text.slice(start, end),
    category,
    source: 'rampart_model',
    confidence: 'high',
    suggestion: 'redact',
  }
}

describe('suppressCourtContextSpans', () => {
  it('does not join a place across a line break', () => {
    const text = 'Leicester\nCounty Court heard the claim.'
    const address = span(text, 0, 'Leicester'.length, 'address')

    expect(suppressCourtContextSpans(text, [address])).toEqual([address])
  })

  it('never discards a span that a union widened over court detail', () => {
    const text = 'County Court at Leicester; Alice Smith attended.'
    const widened = span(
      text,
      text.indexOf('Leicester'),
      text.indexOf(' Smith'),
      'address',
    )

    expect(suppressCourtContextSpans(text, [widened])).toEqual([widened])
  })

  it.each(['Court Lane Dental Ltd', 'Smith v Leicester County Court'])(
    'still redacts %s',
    (text) => {
      expect(
        suppressCourtContextSpans(text, [
          span(text, 0, text.length, 'organisation_name'),
        ]),
      ).toMatchObject([{ suggestion: 'redact' }])
    },
  )
})
