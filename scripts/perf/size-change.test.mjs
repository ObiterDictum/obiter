import { expect, test } from 'bun:test'
import { sizeChanges, sizeTable } from './size-change.mjs'

const sizes = (lazyGzipBytes) => ({
  web: { initialGzipBytes: 1000, lazyGzipBytes },
  desktop: {
    initialJs: 1000,
    initialCss: 1000,
    lazyChunks: 1000,
    payload: 1000,
  },
})
const flagged = (base, head) =>
  sizeChanges(sizes(base), sizes(head))
    .filter(({ explain }) => explain)
    .map(({ label }) => label)

test('growth over one per cent of a total asks for a reason', () => {
  expect(flagged(100_000, 101_001)).toEqual(['Web, loaded later (gzip)'])
})

test('growth of one per cent or less, or shrinking, asks for nothing', () => {
  expect(flagged(100_000, 101_000)).toEqual([])
  expect(flagged(100_000, 50_000)).toEqual([])
})

test('the table gives the bytes added to each total', () => {
  expect(sizeTable(sizeChanges(sizes(100_000), sizes(100_250)))).toContain(
    '| Web, loaded later (gzip) | 100000 | 100250 | +250 (0.25%) |  |',
  )
})

test('a size that was not measured is an error, not a change of nothing', () => {
  expect(() => sizeChanges(sizes(undefined), sizes(1))).toThrow('not measured')
})
