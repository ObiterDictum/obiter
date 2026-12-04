import '@obiter/test-dom'
import { Suspense, type ReactNode } from 'react'
import { afterEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../scripts/test/vitest-compat'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { ToastProvider } from '@obiter/ui'

const tanstackReactRouterModuleKeys = Object.fromEntries(
  Object.keys(await import('@tanstack/react-router')).map((key) => [
    key,
    undefined,
  ]),
)
mock.module('@tanstack/react-router', () =>
  Object.assign(
    { ...tanstackReactRouterModuleKeys },
    (() => ({
      Link: ({
        children,
        to,
        ...props
      }: {
        children: ReactNode
        to: string
      }) => (
        <a href={to} {...props}>
          {children}
        </a>
      ),
      useNavigate: () => () => undefined,
    }))(),
  ),
)

const { CaseLawDocumentView } = await import('./CaseLawDocumentView')

interface Case {
  id: string
  court: string
  citation: string
  text: string
  pageMarkers: string[]
}

const cases: Case[] = [
  {
    id: 'ewhc-ch-2024-946',
    court: 'ewhc/ch',
    citation: '[2024] EWHC 946 (Ch)',
    text: 'The Company carries on business providing family entertainment facilities primarily located at retail and leisure parks and the Company has a total of fifty-two centres across the UK.',
    pageMarkers: ['4', '[Page 5]'],
  },
  {
    id: 'ewhc-kb-2022-3476',
    court: 'ewhc/kb',
    citation: '[2022] EWHC 3476 (KB)',
    text: 'The Council also sent an email to Serco on 21 November at 5.50 p.m. conveying the same information as had previously been given to the first and third defendants and asking for an undertaking in similar terms.',
    pageMarkers: ['7', '8'],
  },
  {
    id: 'ewhc-comm-2022-3522',
    court: 'ewhc/comm',
    citation: '[2022] EWHC 3522 (Comm)',
    text: 'Before me, Mr Jonathan Cohen QC and Mr Ashley Cukier appear on behalf of the Claimant, and Mr Adam Zellick QC and Mr Christopher Longley appear on behalf of the Defendant.',
    pageMarkers: ['2'],
  },
  {
    id: 'ewca-crim-2021-268',
    court: 'ewca/crim',
    citation: '[2021] EWCA Crim 268',
    text: 'This is an appeal against sentence brought by leave of the single judge.',
    pageMarkers: ['Page 3', '6'],
  },
  {
    id: 'ewhc-admin-2020-2465',
    court: 'ewhc/admin',
    citation: '[2020] EWHC 2465 (Admin)',
    text: 'He was convicted in September 2011. On 5 October 2011 he was sentenced to a suspended sentence of one year and two months’ imprisonment suspended for three years, with probation supervision and an obligation to pay compensation.',
    pageMarkers: ['10', '11', '12'],
  },
]

function payload(item: Case, extra: Record<string, unknown> = {}) {
  const paragraphs = [
    { id: 'p1', paragraphNumber: 1, level: 1, text: item.text },
    ...item.pageMarkers.map((text, index) => ({
      id: `m${index}`,
      paragraphNumber: 2,
      level: 1,
      text,
    })),
    {
      id: 'p2',
      paragraphNumber: 3,
      level: 1,
      text: '1999',
    },
  ]
  return {
    document: {
      id: item.id,
      title: 'Stored judgment',
      neutralCitation: item.citation,
      court: item.court,
      dateDecided: '2024-01-31',
      sourceUrl: `https://caselaw.nationalarchives.gov.uk/${item.id}`,
      paragraphs,
    },
    courtParagraphNumbers: true,
    ...extra,
  }
}

function renderCase(body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, json: async () => body }) as Response),
  )
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  return render(
    <ToastProvider>
      <QueryClientProvider client={queryClient}>
        <Suspense fallback={<div>Loading case…</div>}>
          <CaseLawDocumentView caseId="stored-judgment" />
        </Suspense>
      </QueryClientProvider>
    </ToastProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('opens a late citation in its section and finds text across the full judgment', async () => {
  const previousUrl = window.location.href
  const previousScroll = HTMLElement.prototype.scrollIntoView
  HTMLElement.prototype.scrollIntoView = mock(() => {})
  window.history.replaceState(null, '', '#para-125')
  const source = payload(cases[0]!)
  try {
    renderCase({
      ...source,
      document: {
        ...source.document,
        paragraphs: Array.from({ length: 130 }, (_, index) => ({
          id: `p-${index + 1}`,
          paragraphNumber: index + 1,
          text: `Synthetic finding ${index + 1}.`,
        })),
      },
      pages: [{ page: 8, paragraphNumber: 70, offset: 0 }],
    })
    const article = await screen.findByRole('document')
    await waitFor(() => expect(document.activeElement?.id).toBe('para-125'))
    expect(article.querySelector('#para-1')).toBeNull()
    expect(article.querySelectorAll('[data-court-paragraph]')).toHaveLength(10)

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Previous section' })[0]!,
    )
    expect(article.querySelector('#para-70')).toBeTruthy()
    expect(window.location.hash).toBe('')

    const search = screen.getByRole('searchbox', { name: 'Search within case' })
    fireEvent.change(search, { target: { value: 'finding 129' } })
    expect(within(article).getByText('129')).toBeTruthy()
    expect(article.querySelectorAll('[data-court-paragraph]')).toHaveLength(1)

    const jump = screen.getByRole('textbox', { name: 'Go to paragraph' })
    fireEvent.change(jump, { target: { value: 'p. 8' } })
    fireEvent.submit(jump.closest('form') ?? jump)
    await waitFor(() => expect(document.activeElement?.id).toBe('page-8'))
    expect(window.location.hash).toBe('#page-8')
    expect(article.querySelector('#para-70')).toBeTruthy()
  } finally {
    window.history.replaceState(null, '', previousUrl)
    HTMLElement.prototype.scrollIntoView = previousScroll
  }
})

it('jumps to a paragraph number while a find in the case is active', async () => {
  const previousUrl = window.location.href
  const previousScroll = HTMLElement.prototype.scrollIntoView
  HTMLElement.prototype.scrollIntoView = mock(() => {})
  const source = payload(cases[0]!)
  try {
    renderCase({
      ...source,
      document: {
        ...source.document,
        paragraphs: Array.from({ length: 40 }, (_, index) => ({
          id: `p-${index + 1}`,
          paragraphNumber: index + 1,
          text: `Synthetic finding ${index + 1}.`,
        })),
      },
      pages: [
        { page: 1, paragraphNumber: 1, offset: 0 },
        { page: 2, paragraphNumber: 15, offset: 0 },
        { page: 3, paragraphNumber: 30, offset: 0 },
      ],
    })
    const article = await screen.findByRole('document')
    fireEvent.change(
      screen.getByRole('searchbox', { name: 'Search within case' }),
      { target: { value: 'finding 3' } },
    )
    expect(article.querySelector('#para-20')).toBeNull()

    const jump = screen.getByRole('textbox', { name: 'Go to paragraph' })
    fireEvent.change(jump, { target: { value: '20' } })
    fireEvent.submit(jump.closest('form') ?? jump)

    await waitFor(() => expect(document.activeElement?.id).toBe('para-20'))
    expect(window.location.hash).toBe('#para-20')
    expect(screen.getAllByText('Page 2 of 3').length).toBeGreaterThan(0)
  } finally {
    window.history.replaceState(null, '', previousUrl)
    HTMLElement.prototype.scrollIntoView = previousScroll
  }
})

it('shows one source page at a time and opens a cited paragraph on its page', async () => {
  const previousUrl = window.location.href
  const previousScroll = HTMLElement.prototype.scrollIntoView
  HTMLElement.prototype.scrollIntoView = mock(() => {})
  window.history.replaceState(null, '', '#para-9')
  const source = payload(cases[0]!)
  try {
    renderCase({
      ...source,
      document: {
        ...source.document,
        paragraphs: Array.from({ length: 12 }, (_, index) => ({
          id: `p-${index + 1}`,
          paragraphNumber: index + 1,
          text: `Synthetic finding ${index + 1}.`,
        })),
      },
      pages: [
        { page: 1, paragraphNumber: 1, offset: 0 },
        { page: 2, paragraphNumber: 5, offset: 0 },
        { page: 3, paragraphNumber: 9, offset: 0 },
      ],
    })
    const article = await screen.findByRole('document')
    await waitFor(() => expect(document.activeElement?.id).toBe('para-9'))
    expect(screen.getAllByText('Page 3 of 3').length).toBeGreaterThan(0)
    expect(article.querySelectorAll('[data-court-paragraph]')).toHaveLength(4)
    expect(article.querySelector('#para-8')).toBeNull()

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Previous page' })[0]!,
    )
    expect(screen.getAllByText('Page 2 of 3').length).toBeGreaterThan(0)
    expect(article.querySelector('#para-5')).toBeTruthy()
    expect(article.querySelector('#para-9')).toBeNull()
    expect(window.location.hash).toBe('')
  } finally {
    window.history.replaceState(null, '', previousUrl)
    HTMLElement.prototype.scrollIntoView = previousScroll
  }
})

describe('judgment page markers printed in the source text', () => {
  for (const item of cases) {
    it(`drops the page markers a ${item.court} transcript carries in its paragraph text`, async () => {
      renderCase(payload(item))

      const document = await screen.findByRole('document')
      expect(within(document).getByText(item.text)).toBeTruthy()
      for (const marker of item.pageMarkers) {
        expect(within(document).queryByText(marker)).toBeNull()
      }
      expect(within(document).getByText('1999')).toBeTruthy()
    })
  }

  it('keeps the PDF page jump when the page map starts at a stored page marker', async () => {
    const item = cases[0]!
    renderCase(
      payload(item, {
        pages: [
          { page: 47, paragraphNumber: 1, offset: 4 },
          { page: 48, paragraphNumber: 2, offset: 0 },
        ],
        pageCount: 80,
      }),
    )

    const document = await screen.findByRole('document')
    const marker = within(document).getByText('Page 47')
    expect(marker.parentElement?.id).toBe('page-47')
  })
})
