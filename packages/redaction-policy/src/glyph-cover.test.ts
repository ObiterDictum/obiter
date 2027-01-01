import { describe, expect, it } from 'bun:test'
import {
  coverRectsForSpan,
  glyphCoverRect,
  snapDeviceCoverOutward,
} from './glyph-cover'

describe('glyphCoverRect', () => {
  it('uses font ascent/descent when provided', () => {
    const covered = glyphCoverRect({
      x: 40,
      y: 100,
      width: 50,
      fontSize: 20,
      ink: 'Karl',
      ascent: 20 * 0.718,
      descent: 20 * 0.207,
    })
    const slack = 20 * 0.08
    expect(covered.y + covered.height).toBeCloseTo(100 + 20 * 0.718 + slack, 5)
    expect(100 - covered.y).toBeCloseTo(20 * 0.207 + slack, 5)
  })

  it('deepens descent for J beyond the font descent line', () => {
    const jones = glyphCoverRect({
      x: 40,
      y: 100,
      width: 12,
      fontSize: 20,
      ink: 'J',
      ascent: 14,
      descent: 4,
    })
    expect(100 - jones.y).toBeGreaterThan(4 + 20 * 0.08)
    expect(jones.x).toBeLessThan(40)
  })
})

describe('snapDeviceCoverOutward', () => {
  it('floors min edges and ceils max edges', () => {
    expect(
      snapDeviceCoverOutward({
        left: 579.768,
        right: 609.048,
        top: 929.136,
        bottom: 986.88,
      }),
    ).toEqual({ left: 579, right: 610, top: 929, bottom: 987 })
  })
})

describe('coverRectsForSpan', () => {
  it('drops non-finite segment geometry instead of returning NaN rects', () => {
    const covers = coverRectsForSpan({
      segments: [
        {
          start: 0,
          end: 2,
          pageIndex: 0,
          x: 40,
          y: 100,
          width: 20,
          height: 20,
          advances: [Number.NaN, 10],
          glyphWidthOverrides: {},
        },
      ],
      spanStart: 0,
      spanEnd: 1,
      spanText: 'A',
    })

    expect(covers).toEqual([])
  })

  it('uses interpolation for legacy segments whose advances lack width overrides', () => {
    const covers = coverRectsForSpan({
      segments: [
        {
          start: 0,
          end: 2,
          pageIndex: 0,
          x: 40,
          y: 100,
          width: 20,
          height: 20,
          advances: [4, 10],
        },
      ],
      spanStart: 1,
      spanEnd: 2,
      spanText: 'B',
    })

    expect(covers).toHaveLength(1)
    expect(covers[0]!.x).toBeCloseTo(49.2, 5)
  })
})

it('keeps one bar to one page and one column', () => {
  const bars = (x: number, pageIndex: number) =>
    coverRectsForSpan({
      segments: [
        {
          start: 0,
          end: 1,
          pageIndex: 0,
          x: 40,
          y: 100,
          width: 40,
          height: 12,
        },
        { start: 2, end: 3, pageIndex, x, y: 100, width: 40, height: 12 },
      ],
      spanStart: 0,
      spanEnd: 3,
      spanText: 'A B',
      mergeWhitespace: true,
    })

  expect(bars(83, 0)).toHaveLength(1)
  expect(bars(83, 1)).toHaveLength(2)
  expect(bars(200, 0)).toHaveLength(2)
})
