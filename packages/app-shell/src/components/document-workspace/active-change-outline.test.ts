import { describe, expect, it } from 'bun:test'
import {
  mergeActiveChangeRects,
  type ActiveChangeRect,
} from './active-change-outline'

const rect = (
  left: number,
  top: number,
  width: number,
  height = 12,
): ActiveChangeRect => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
})

describe('mergeActiveChangeRects', () => {
  it('keeps a single selected part as one box', () => {
    expect(mergeActiveChangeRects([rect(40, 10, 12)])).toEqual([
      rect(40, 10, 12),
    ])
  })

  it('joins adjacent deletion and insertion parts into one box', () => {
    expect(
      mergeActiveChangeRects([rect(40, 10, 12), rect(52, 10, 12)]),
    ).toEqual([rect(40, 10, 24)])
  })

  it('keeps a change that wraps over two lines as one box per line', () => {
    expect(
      mergeActiveChangeRects([rect(200, 10, 30), rect(40, 24, 25)]),
    ).toEqual([rect(200, 10, 30), rect(40, 24, 25)])
  })
})
