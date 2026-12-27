import { describe, expect, it } from 'bun:test'
import {
  applyPseudonymised,
  applyRedacted,
  assertSpansCovered,
  createTokenMap,
  pseudonymisedRegions,
  RedactionCoverageError,
} from './apply'
import type { Decisions, RedactionSpan } from './types'

const text = 'North Harbour Trading Company Limited met Harbour Trading.'

function span(
  value: string,
  category: RedactionSpan['category'] = 'organisation_name',
  from = 0,
): RedactionSpan {
  const start = text.indexOf(value, from)
  return {
    id: `${category}_${start}_${value.length}`,
    start,
    end: start + value.length,
    text: value,
    category,
    source: 'rampart_model',
    confidence: 'high',
    suggestion: 'redact',
  }
}

function decide(
  spans: RedactionSpan[],
  decision: Decisions[string]['decision'] = 'accept',
): Decisions {
  return Object.fromEntries(
    spans.map(({ id }) => [
      id,
      { decision, decidedBy: 'usr_1', decidedAt: '2026-12-27T00:00:00.000Z' },
    ]),
  )
}

function orders<T>(items: T[]): T[][] {
  if (items.length < 2) return [items]
  return items.flatMap((item, index): T[][] =>
    orders(items.filter((_, other) => other !== index)).map((rest) => [
      item,
      ...rest,
    ]),
  )
}

function restore(output: string, tokens: Record<string, string>) {
  return output.replace(
    /\[([A-Z_]+_\d+)\]/gu,
    (_, token) => tokens[token] ?? '',
  )
}

describe('merging spans in plain-text output', () => {
  it.each([
    [
      'partly overlapping',
      [span('North Harbour', 'person_name'), span('Harbour Trading Company')],
      '[ORGANISATION_NAME_1] Limited met Harbour Trading.',
    ],
    [
      'one inside another',
      [span('North Harbour Trading'), span('Harbour', 'person_name')],
      '[ORGANISATION_NAME_1] Company Limited met Harbour Trading.',
    ],
    [
      'two inside another',
      [
        span('North Harbour Trading Company'),
        span('North', 'person_name'),
        span('Trading', 'address'),
      ],
      '[ORGANISATION_NAME_1] Limited met Harbour Trading.',
    ],
    [
      'three in a chain',
      [
        span('North Harbour', 'person_name'),
        span('Harbour Trading'),
        span('Trading Company Limited', 'address'),
      ],
      '[ADDRESS_1] met Harbour Trading.',
    ],
    [
      'touching',
      [span('North ', 'person_name'), span('Harbour Trading')],
      '[PERSON_NAME_1][ORGANISATION_NAME_1] Company Limited met Harbour Trading.',
    ],
    [
      'the same words twice',
      [span('North Harbour', 'person_name'), span('North Harbour', 'address')],
      '[ADDRESS_1] Trading Company Limited met Harbour Trading.',
    ],
    [
      'a value repeated on its own',
      [span('Harbour Trading'), span('Harbour Trading', undefined, 40)],
      'North [ORGANISATION_NAME_1] Company Limited met [ORGANISATION_NAME_1].',
    ],
  ])('replaces spans that are %s in any order', (_, spans, expected) => {
    const decisions = decide(spans)
    for (const ordered of orders(spans)) {
      const output = applyPseudonymised(text, ordered, decisions)
      expect(output).toBe(expected)
      expect(restore(output, createTokenMap(text, ordered, decisions))).toBe(
        text,
      )
    }
  })

  it('leaves a rejected span alone and merges only the accepted ones', () => {
    const accepted = span('Harbour Trading Company')
    const rejected = [span('North Harbour', 'person_name'), span('Limited')]
    const decisions = { ...decide(rejected, 'reject'), ...decide([accepted]) }
    for (const ordered of orders([accepted, ...rejected]))
      expect(applyPseudonymised(text, ordered, decisions)).toBe(
        'North [ORGANISATION_NAME_1] Limited met Harbour Trading.',
      )
  })

  it('matches a character-by-character model for generated spans', () => {
    let seed = 7
    const next = (limit: number) => {
      seed = (seed * 48_271) % 2_147_483_647
      return seed % limit
    }
    const categories = ['person_name', 'organisation_name', 'address'] as const
    for (let round = 0; round < 500; round += 1) {
      const spans = Array.from({ length: 1 + next(7) }, (_, index) => {
        const start = next(text.length - 1)
        const end = start + 1 + next(Math.min(20, text.length - start))
        return {
          ...span('North'),
          id: `span_${index}`,
          start,
          end,
          text: text.slice(start, end),
          category: categories[next(categories.length)] ?? 'address',
        }
      })
      const decisions = {
        ...decide(spans),
        ...decide(
          spans.filter(() => next(4) === 0),
          'reject',
        ),
      }
      const accepted = spans.filter(
        ({ id }) => decisions[id]?.decision === 'accept',
      )
      const kept = [...text]
        .map((character, index) =>
          accepted.some(({ start, end }) => index >= start && index < end)
            ? ''
            : character,
        )
        .join('')
      const output = applyPseudonymised(text, spans, decisions)
      expect(output.replace(/\[[A-Z_]+_\d+\]/gu, '')).toBe(kept)
      expect(restore(output, createTokenMap(text, spans, decisions))).toBe(text)
      expect(applyPseudonymised(text, [...spans].reverse(), decisions)).toBe(
        output,
      )
      expect(() => applyRedacted(text, spans, decisions)).not.toThrow()
    }
  })

  it('names every source span of a merged region', () => {
    const spans = [
      span('North Harbour', 'person_name'),
      span('Harbour Trading Company'),
    ]
    expect(pseudonymisedRegions(text, spans, decide(spans))).toEqual([
      {
        start: 0,
        end: 29,
        spanIds: spans.map(({ id }) => id),
        text: 'North Harbour Trading Company',
        token: 'ORGANISATION_NAME_1',
      },
    ])
  })
})

describe('assertSpansCovered', () => {
  const target = span('Harbour Trading')
  const { start, end } = target

  it.each([
    ['one range', [{ start, end }]],
    ['a wider range', [{ start: 0, end: text.length }]],
    [
      'touching ranges in any order',
      [
        { start: start + 4, end },
        { start, end: start + 4 },
      ],
    ],
  ])('accepts %s', (_, ranges) => {
    expect(() =>
      assertSpansCovered([target], decide([target]), ranges),
    ).not.toThrow()
  })

  it.each([
    ['no ranges', []],
    ['a range that starts late', [{ start: start + 1, end }]],
    ['a range that ends early', [{ start, end: end - 1 }]],
    [
      'a gap between ranges',
      [
        { start, end: start + 4 },
        { start: start + 5, end },
      ],
    ],
  ])('rejects %s', (_, ranges) => {
    expect(() =>
      assertSpansCovered([target], decide([target]), ranges),
    ).toThrow(RedactionCoverageError)
  })

  it('ignores spans that do not change the output', () => {
    expect(() =>
      assertSpansCovered([target], decide([target], 'reject'), []),
    ).not.toThrow()
  })
})
