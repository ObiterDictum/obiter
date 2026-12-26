import '@obiter/test-dom'
import { afterEach, expect, it } from 'bun:test'
import { cleanup, render } from '@testing-library/react'
import {
  createRootRoute,
  createRouter,
  createMemoryHistory,
  RouterProvider,
} from '@tanstack/react-router'
import { JudgmentPageText } from './JudgmentPageText'
import {
  judgmentAnnotations,
  judgmentCitationTarget,
  judgmentImageUrl,
} from './judgment-annotations'

afterEach(cleanup)

const paragraph = {
  id: 'p1',
  paragraphNumber: 1,
  text: 'Alpha Beta Gamma',
  footnotes: [{ offset: 5, marker: '1', text: 'Separate note' }],
  images: [{ offset: 10, src: 'image1.png' }],
  citations: [
    {
      offset: 0,
      length: 5,
      type: 'case' as const,
      href: 'https://caselaw.nationalarchives.gov.uk/ewca/civ/2020/1292',
    },
  ],
}

it('interleaves page labels, notes, images and citation spans without changing source text', async () => {
  const component = () => (
    <JudgmentPageText
      text={paragraph.text}
      paragraph={paragraph}
      query=""
      at={0}
      sourceUrl="https://caselaw.nationalarchives.gov.uk/ewhc/pat/2021/1377"
      pages={[{ at: 0, page: 1, paragraphNumber: 1, offset: 7 }]}
    />
  )
  const router = createRouter({
    routeTree: createRootRoute({ component }),
    history: createMemoryHistory(),
  })
  await router.load()
  const { container } = render(<RouterProvider router={router} />)
  expect(
    Array.from(container.querySelectorAll('[data-source-text]'))
      .map((n) => n.textContent)
      .join(''),
  ).toBe(paragraph.text)
  expect(container.querySelector('summary')?.getAttribute('aria-label')).toBe(
    'Footnote 1',
  )
  expect(container.querySelector('img')?.getAttribute('src')).toBe(
    'https://assets.caselaw.nationalarchives.gov.uk/ewhc/pat/2021/1377/image1.png',
  )
  expect(container.querySelector('a')?.getAttribute('href')).toBe(
    '/cases/ewca-civ-2020-1292',
  )
  expect(container.querySelector('[data-page-marker]')?.textContent).toBe(
    'Page 1',
  )
})

it('keeps the outer citation and discards nested and out-of-range annotations', () => {
  const result = judgmentAnnotations(paragraph.text, {
    ...paragraph,
    footnotes: [{ offset: 90, marker: '2', text: 'Invalid' }],
    images: [{ offset: -1, src: 'bad.png' }],
    citations: [
      { offset: 1, length: 2, type: 'case' },
      { offset: 0, length: 5, type: 'case' },
      { offset: 14, length: 10, type: 'case' },
    ],
  })
  expect(result.citations).toEqual([{ offset: 0, length: 5, type: 'case' }])
  expect(result.footnotes).toEqual([])
  expect(result.images).toEqual([])
})

it('refuses image sources outside the judgment host and non-bare filenames', () => {
  expect(
    judgmentImageUrl('https://example.com/ewca/1', 'image.png'),
  ).toBeUndefined()
  expect(
    judgmentImageUrl(
      'https://caselaw.nationalarchives.gov.uk/ewca/1',
      '../image.png',
    ),
  ).toBeUndefined()
  expect(judgmentImageUrl(undefined, 'image.png')).toBeUndefined()
})

it('routes supported legislation internally and refuses unsafe citation links', () => {
  expect(
    judgmentCitationTarget({
      offset: 0,
      length: 1,
      type: 'legislation',
      href: 'https://www.legislation.gov.uk/ukpga/1971/77',
    }),
  ).toBe('/ln/ukpga/1971/77')
  expect(
    judgmentCitationTarget({
      offset: 0,
      length: 1,
      type: 'legislation',
      href: 'https://www.legislation.gov.uk/id/ukpga/1971/77/section/1',
    }),
  ).toBe('/ln/ukpga/1971/77/section/1')
  expect(
    judgmentCitationTarget({
      offset: 0,
      length: 1,
      type: 'case',
      canonical: 'A v B',
    }),
  ).toBeUndefined()
  expect(
    judgmentCitationTarget({
      offset: 0,
      length: 1,
      type: 'case',
      href: 'https://example.com/x',
    }),
  ).toBeUndefined()
})

it('uses source canonical identifiers for legislation links when no usable href exists', () => {
  expect(
    judgmentCitationTarget(
      {
        offset: 0,
        length: 1,
        type: 'legislation',
        canonical: '2018 asp 4',
      },
      new Set(),
    ),
  ).toBe('https://www.legislation.gov.uk/asp/2018/4')
  expect(
    judgmentCitationTarget(
      {
        offset: 0,
        length: 1,
        type: 'legislation',
        canonical: '2004 c. 7 s. 9',
      },
      new Set(),
    ),
  ).toBe('https://www.legislation.gov.uk/ukpga/2004/7/section/9')
  expect(
    judgmentCitationTarget(
      {
        offset: 0,
        length: 1,
        type: 'legislation',
        canonical: '2004 c. 7',
      },
      new Set(['ukpga/2004/7']),
    ),
  ).toBe('/ln/ukpga/2004/7')
  expect(
    judgmentCitationTarget(
      {
        offset: 0,
        length: 1,
        type: 'legislation',
        canonical: 'not a legislation identifier',
      },
      new Set(),
    ),
  ).toBeUndefined()
})

it('maps judgment canonical citations for the new types and Northern Ireland instruments', () => {
  const external = (canonical: string) =>
    judgmentCitationTarget(
      { offset: 0, length: 1, type: 'legislation', canonical },
      new Set(),
    )
  expect(external('2011 c. 5 (N.I.)')).toBe(
    'https://www.legislation.gov.uk/nia/2011/5',
  )
  expect(external('2011 c. 5 (N.I.) s. 2')).toBe(
    'https://www.legislation.gov.uk/nia/2011/5/section/2',
  )
  expect(external('2000 c. 1 (N.I.)')).toBe(
    'https://www.legislation.gov.uk/nia/2000/1',
  )
  expect(
    judgmentCitationTarget({
      offset: 0,
      length: 1,
      type: 'legislation',
      canonical: '1967 c. 18 (N.I.)',
    }),
  ).toBeUndefined()
  expect(external('2018 asc 4')).toBe(
    'https://www.legislation.gov.uk/asc/2018/4',
  )
  expect(external('2006 anaw 1')).toBe(
    'https://www.legislation.gov.uk/anaw/2006/1',
  )
  expect(external('2011 nawm 1')).toBe(
    'https://www.legislation.gov.uk/mwa/2011/1',
  )
  expect(external('SI 1998/3132')).toBe(
    'https://www.legislation.gov.uk/uksi/1998/3132',
  )
  expect(external('SI 1998/3132 (N.I.)')).toBe(
    'https://www.legislation.gov.uk/nisi/1998/3132',
  )
  expect(
    judgmentCitationTarget(
      {
        offset: 0,
        length: 1,
        type: 'legislation',
        canonical: 'SI 1998/3132 (N.I.)',
      },
      new Set(['nisi/1998/3132']),
    ),
  ).toBe('/ln/nisi/1998/3132')
})

it('links only held Acts internally once the directory resolves', () => {
  const held = new Set(['ukpga/2010/15'])
  const cite = (href: string) =>
    judgmentCitationTarget(
      { offset: 0, length: 1, type: 'legislation', href },
      held,
    )
  expect(cite('https://www.legislation.gov.uk/ukpga/2010/15')).toBe(
    '/ln/ukpga/2010/15',
  )
  expect(
    cite('https://www.legislation.gov.uk/id/ukpga/2010/15/section/4'),
  ).toBe('/ln/ukpga/2010/15/section/4')
  expect(cite('https://www.legislation.gov.uk/ukpga/1971/77')).toBe(
    'https://www.legislation.gov.uk/ukpga/1971/77',
  )
  expect(
    judgmentCitationTarget({
      offset: 0,
      length: 1,
      type: 'legislation',
      href: 'https://www.legislation.gov.uk/ukpga/1971/77',
    }),
  ).toBe('/ln/ukpga/1971/77')
})

it('accepts optional annotation fields and distinguishes printed and physical pages', async () => {
  const { judgmentParagraphSchema, judgmentPageSchema } =
    await import('@obiter/contracts')
  expect(judgmentParagraphSchema.parse(paragraph).footnotes?.[0]?.text).toBe(
    'Separate note',
  )
  expect(
    judgmentPageSchema.parse({
      page: 1,
      pdfPage: 2,
      paragraphNumber: 1,
      offset: 0,
    }),
  ).toEqual({ page: 1, pdfPage: 2, paragraphNumber: 1, offset: 0 })
  expect(
    judgmentParagraphSchema.safeParse({ ...paragraph, footnotes: [] }).success,
  ).toBe(false)
  expect(
    judgmentParagraphSchema.safeParse({
      ...paragraph,
      images: [{ offset: 0, src: '../image.png' }],
    }).success,
  ).toBe(false)
  expect(
    judgmentPageSchema.safeParse({
      page: 1,
      pdfPage: 0,
      paragraphNumber: 1,
      offset: 0,
    }).success,
  ).toBe(false)
})
