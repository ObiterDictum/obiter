import { expect, it } from 'bun:test'
import { pageAtPosition, placePages } from './judgment-pages'
const entries = [1, 2, 3].map((n) => ({ id: `p${n}`, paragraphNumber: n }))
it('only cites a page whose start is known and does not bridge an omitted page', () => {
  const pages = placePages(
    [
      { page: 3, paragraphNumber: 1, offset: 20 },
      { page: 5, paragraphNumber: 3, offset: 0 },
    ],
    entries,
  )
  expect(pageAtPosition(pages, 0, 0)).toBeUndefined()
  expect(pageAtPosition(pages, 0, 20)).toBe(3)
  expect(pageAtPosition(pages, 1, 0)).toBeUndefined()
  expect(pageAtPosition(pages, 2, 0)).toBe(5)
})
