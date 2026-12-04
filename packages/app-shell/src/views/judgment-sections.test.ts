import { expect, it } from 'bun:test'
import type { JudgmentParagraph } from '@obiter/contracts'
import { placePages } from './judgment-pages'
import { judgmentPageSections, sectionLabel } from './judgment-sections'

const paragraphs = [1, 2, 3, 4, 5, 6].map(
  (n) =>
    ({
      id: `p${n}`,
      paragraphNumber: n,
      text: `Paragraph ${n}`,
    }) as JudgmentParagraph,
)
const entries = paragraphs.map((paragraph, at) => ({ paragraph, at }))

it('splits a judgment at the start of each source page', () => {
  const pages = placePages(
    [
      { page: 1, paragraphNumber: 1, offset: 0 },
      { page: 2, paragraphNumber: 3, offset: 0 },
      { page: 3, paragraphNumber: 5, offset: 0 },
    ],
    paragraphs,
  )
  const sections = judgmentPageSections(entries, pages)
  expect(sections.map((s) => s.entries.map((e) => e.at))).toEqual([
    [0, 1],
    [2, 3],
    [4, 5],
  ])
  expect(sections.map(sectionLabel)).toEqual(['Page 1', 'Page 2', 'Page 3'])
})

it('keeps a paragraph on the page it starts on when a page begins inside it', () => {
  const pages = placePages(
    [
      { page: 1, paragraphNumber: 1, offset: 0 },
      { page: 2, paragraphNumber: 2, offset: 40 },
      { page: 3, paragraphNumber: 2, offset: 900 },
      { page: 4, paragraphNumber: 5, offset: 0 },
    ],
    paragraphs,
  )
  const sections = judgmentPageSections(entries, pages)
  expect(sections.map((s) => s.entries.map((e) => e.at))).toEqual([
    [0, 1],
    [2, 3],
    [4, 5],
  ])
  expect(sections.map(sectionLabel)).toEqual(['Page 1', 'Pages 2–3', 'Page 4'])
})

it('puts front matter before the first page marker on the first page', () => {
  const pages = placePages(
    [
      { page: 1, paragraphNumber: 3, offset: 0 },
      { page: 2, paragraphNumber: 5, offset: 0 },
    ],
    paragraphs,
  )
  const sections = judgmentPageSections(entries, pages)
  expect(sections.map((s) => s.entries.map((e) => e.at))).toEqual([
    [0, 1, 2, 3],
    [4, 5],
  ])
})

it('falls back to fixed-size sections without page data', () => {
  const sections = judgmentPageSections(entries, undefined)
  expect(sections).toHaveLength(1)
  expect(sectionLabel(sections[0])).toBeUndefined()
})

it('counts the pages before the first marker when the page map starts late', () => {
  const pages = placePages(
    [
      { page: 3, paragraphNumber: 3, offset: 0 },
      { page: 4, paragraphNumber: 5, offset: 0 },
    ],
    paragraphs,
  )
  const sections = judgmentPageSections(entries, pages)
  expect(sections.map(sectionLabel)).toEqual(['Pages 1–3', 'Page 4'])
})
