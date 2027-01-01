import { describe, expect, it } from 'bun:test'
import { wrapLines, type WrappedLine } from '../../document-page-flow'
import { offsetVertically } from './paragraph-arrow'

const FONT = 16
const NO_WRAP = 10_000_000

const rowsOf = (text: string, widthPx = NO_WRAP): WrappedLine[] =>
  wrapLines(text, FONT, widthPx)

function ownedEnd(lines: WrappedLine[], index: number): number {
  const line = lines[index]!
  const next = lines[index + 1]
  return next && next.from === line.to ? line.to - 1 : line.to
}

function spanOf(line: WrappedLine): string {
  return `[${line.from}, ${line.to})`
}

describe('trailing-row property matrix', () => {
  const SEGMENTS = ['', 'alpha', 'alpha bravo charlie']
  const WIDTHS = [1, 40, 90, NO_WRAP]

  function texts(): string[] {
    const out: string[] = []
    for (let count = 1; count <= 3; count += 1) {
      const walk = (prefix: string[], depth: number) => {
        if (depth === 0) {
          for (let trailing = 0; trailing <= 3; trailing += 1) {
            out.push(`${prefix.join('\n')}${'\n'.repeat(trailing)}`)
          }
          return
        }
        for (const segment of SEGMENTS) walk([...prefix, segment], depth - 1)
      }
      walk([], count)
    }
    return out
  }

  it('moves one adjacent row at a time and never off the ends', () => {
    for (const text of texts()) {
      for (const width of WIDTHS) {
        const lines = rowsOf(text, width)
        for (let index = 0; index < lines.length; index += 1) {
          const line = lines[index]!
          const previous = lines[index - 1]
          const next = lines[index + 1]
          const offset = ownedEnd(lines, index)
          const column = offset - line.from
          const down = offsetVertically({
            key: 'ArrowDown',
            offset,
            lines,
            column,
          })
          const up = offsetVertically({ key: 'ArrowUp', offset, lines, column })
          if (next) {
            expect(
              down != null && down >= next.from && down <= next.to,
              `down from row ${index} ${spanOf(line)} left row ${spanOf(next)}`,
            ).toBe(true)
          } else {
            expect(down).toBeUndefined()
          }
          if (previous) {
            expect(
              up != null && up >= previous.from && up <= previous.to,
              `up from row ${index} ${spanOf(line)} left row ${spanOf(previous)}`,
            ).toBe(true)
          } else {
            expect(up).toBeUndefined()
          }
          for (const moved of [down, up]) {
            if (moved == null) continue
            expect(moved).toBeGreaterThanOrEqual(0)
            expect(moved).toBeLessThanOrEqual(text.length)
          }
        }
      }
    }
  })
})
