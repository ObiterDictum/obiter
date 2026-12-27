import { describe, expect, it } from 'bun:test'
import { takeLine, wrapLines, type WrappedLine } from '../../document-page-flow'
import {
  createVerticalCaretColumn,
  offsetAfterArrow,
  offsetVertically,
  retainVerticalColumn,
  visualColumn,
  type ArrowNeighbor,
  type VerticalCaretColumn,
} from './paragraph-arrow'

const FONT = 16
const NO_WRAP = 10_000_000

const rowsOf = (text: string, widthPx = NO_WRAP): WrappedLine[] =>
  wrapLines(text, FONT, widthPx)

function exactWidth(text: string): number {
  let width = 1
  while (takeLine(text, 0, FONT, width) < text.length) width += 1
  return width
}

function verticalMove(input: {
  state: VerticalCaretColumn
  lines: WrappedLine[]
  offset: number
  key: 'ArrowUp' | 'ArrowDown'
}): number | undefined {
  const column = retainVerticalColumn(input.state, input.lines, input.offset)
  return offsetVertically({
    key: input.key,
    offset: input.offset,
    lines: input.lines,
    column,
  })
}

function neighbor(id: string, text: string, widthPx = NO_WRAP): ArrowNeighbor {
  return { id, text, lines: rowsOf(text, widthPx) }
}

describe('the trailing empty row', () => {
  it('owns the final caret offset and sits below the line it follows', () => {
    const lines = rowsOf('alpha\n')
    expect(lines).toEqual([
      { text: 'alpha', from: 0, to: 5 },
      { text: '', from: 6, to: 6 },
    ])
    expect(visualColumn(lines, 6)).toBe(0)
    expect(visualColumn(lines, 5)).toBe(5)
    expect(
      offsetVertically({ key: 'ArrowUp', offset: 6, lines, column: 0 }),
    ).toBe(0)
    expect(
      offsetVertically({ key: 'ArrowUp', offset: 6, lines, column: 5 }),
    ).toBe(5)
    expect(
      offsetVertically({ key: 'ArrowDown', offset: 5, lines, column: 5 }),
    ).toBe(6)
  })

  it('represents both empty rows of a double trailing break', () => {
    const lines = rowsOf('alpha\n\n')
    expect(lines).toEqual([
      { text: 'alpha', from: 0, to: 5 },
      { text: '', from: 6, to: 6 },
      { text: '', from: 7, to: 7 },
    ])
    expect(visualColumn(lines, 6)).toBe(0)
    expect(visualColumn(lines, 7)).toBe(0)
    const state = createVerticalCaretColumn()
    let offset = 5
    for (const expected of [6, 7]) {
      offset = verticalMove({ state, lines, offset, key: 'ArrowDown' })!
      expect(offset).toBe(expected)
    }
    for (const expected of [6, 5]) {
      offset = verticalMove({ state, lines, offset, key: 'ArrowUp' })!
      expect(offset).toBe(expected)
    }
  })

  it('gives a break-only paragraph its initial and trailing rows', () => {
    const lines = rowsOf('\n')
    expect(lines).toEqual([
      { text: '', from: 0, to: 0 },
      { text: '', from: 1, to: 1 },
    ])
    const state = createVerticalCaretColumn()
    expect(verticalMove({ state, lines, offset: 0, key: 'ArrowDown' })).toBe(1)
    expect(verticalMove({ state, lines, offset: 1, key: 'ArrowUp' })).toBe(0)
    expect(
      offsetVertically({ key: 'ArrowUp', offset: 0, lines, column: 0 }),
    ).toBeUndefined()
  })

  it('gives a single row to an empty paragraph', () => {
    const lines = rowsOf('')
    expect(lines).toEqual([{ text: '', from: 0, to: 0 }])
    expect(
      offsetVertically({ key: 'ArrowDown', offset: 0, lines, column: 0 }),
    ).toBeUndefined()
  })

  it('adds the empty row after a soft-wrapped line that ends in a break', () => {
    const text = 'alpha bravo charlie delta echo\n'
    const lines = rowsOf(text, 90)
    const wrapped = rowsOf('alpha bravo charlie delta echo', 90)
    expect(lines).toEqual([
      ...wrapped,
      { text: '', from: text.length, to: text.length },
    ])
    expect(visualColumn(lines, text.length)).toBe(0)
    const above = lines[lines.length - 2]!
    expect(above.to).toBe(text.length - 1)
    expect(
      offsetVertically({
        key: 'ArrowUp',
        offset: text.length,
        lines,
        column: 0,
      }),
    ).toBe(above.from)
  })

  it('adds the empty row to a line that exactly fills the wrap width', () => {
    const text = 'alpha'
    const width = exactWidth(text)
    expect(takeLine(text, 0, FONT, width)).toBe(text.length)
    expect(rowsOf(`${text}\n`, width)).toEqual([
      { text, from: 0, to: text.length },
      { text: '', from: text.length + 1, to: text.length + 1 },
    ])
  })
})

describe('crossing a paragraph at the trailing row', () => {
  const text = 'alpha\n'
  const lines = rowsOf(text)

  it('visits the trailing row before leaving the paragraph', () => {
    const next = neighbor('below', 'beta')
    expect(
      offsetAfterArrow({
        key: 'ArrowDown',
        offset: 5,
        text,
        lines,
        column: 5,
        next,
      }),
    ).toBeUndefined()
    expect(
      offsetAfterArrow({
        key: 'ArrowDown',
        offset: 6,
        text,
        lines,
        column: 0,
        next,
      }),
    ).toEqual({ paragraphId: 'below', offset: 0 })
  })

  it('returns from the next paragraph to the trailing row', () => {
    const previous = neighbor('above', text)
    expect(
      offsetAfterArrow({
        key: 'ArrowUp',
        offset: 0,
        text: 'beta',
        lines: rowsOf('beta'),
        column: 0,
        previous,
      }),
    ).toEqual({ paragraphId: 'above', offset: 6 })
  })
})

describe('the desired column at the trailing row', () => {
  it('recovers the column when a long line is reached again', () => {
    const text = `${'a'.repeat(80)}\n`
    const lines = rowsOf(text)
    const next = neighbor('below', `${'b'.repeat(80)}`)
    const state = createVerticalCaretColumn()
    let offset = 40
    offset = verticalMove({ state, lines, offset, key: 'ArrowDown' })!
    expect(offset).toBe(81)
    offset = verticalMove({ state, lines, offset, key: 'ArrowUp' })!
    expect(offset).toBe(40)
    expect(
      offsetAfterArrow({
        key: 'ArrowDown',
        offset: 81,
        text,
        lines,
        column: retainVerticalColumn(state, lines, 81),
        next,
      }),
    ).toEqual({ paragraphId: 'below', offset: 40 })
  })
})
