import '@obiter/test-dom'
import { Suspense, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../scripts/test/vitest-compat'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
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
        params,
        hash,
        ...props
      }: {
        children: ReactNode
        to: string
        params?: Record<string, string>
        hash?: string
        [key: string]: unknown
      }) => {
        let href = to
        if (params) {
          for (const [key, value] of Object.entries(params)) {
            href = href.replace(key === '_splat' ? /\$$/ : `$${key}`, value)
          }
        }
        if (hash) href += `#${hash}`
        return (
          <a href={href} {...props}>
            {children}
          </a>
        )
      },
      useNavigate: () => () => undefined,
    }))(),
  ),
)

const { CaseLawDocumentView } = await import('./CaseLawDocumentView')

const DOCUMENT_PAYLOAD = {
  document: {
    id: 'uksc-2024-3',
    title: 'Potanina v Potanin',
    neutralCitation: '[2024] UKSC 3',
    court: 'uksc',
    dateDecided: '2024-01-31',
    sourceUrl: 'https://caselaw.nationalarchives.gov.uk/uksc/2024/3',
    paragraphs: [
      {
        id: 'p1',
        paragraphNumber: 10,
        text: 'The appellant appeals the decision below.',
      },
      {
        id: 'p2',
        paragraphNumber: 11,
        text: 'The central issue is jurisdiction.',
      },
    ],
  },
  courtParagraphNumbers: true,
}

function jsonResponse(body: unknown): Response {
  return {
    ok: true,
    json: async () => body,
  } as Response
}

function mockFetch(payload = DOCUMENT_PAYLOAD): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (url: string) => {
    if (
      url.includes(`/api/search/documents/${encodeURIComponent('uksc-2024-3')}`)
    ) {
      return jsonResponse(payload)
    }
    if (url.includes('/api/search/legislation/acts')) {
      return jsonResponse({ acts: [] })
    }
    if (url.includes('/api/documents/citation-targets')) {
      return jsonResponse({ documents: [] })
    }
    return jsonResponse({})
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderView(caseId = 'uksc-2024-3') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  return render(
    <ToastProvider>
      <QueryClientProvider client={queryClient}>
        <Suspense fallback={<div>Loading case…</div>}>
          <CaseLawDocumentView caseId={caseId} />
        </Suspense>
      </QueryClientProvider>
    </ToastProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('CaseLawDocumentView', () => {
  it('renders each paragraph with its stored court number and anchor', async () => {
    mockFetch()
    renderView()

    const label = await screen.findByLabelText('Paragraph 11')
    expect(label.textContent).toBe('11')
    expect(label.closest('p')?.id).toBe('para-11')
    expect(screen.queryByLabelText('Paragraph 2')).toBeNull()
  })
})

const STRUCTURED_PAYLOAD = {
  ...DOCUMENT_PAYLOAD,
  document: {
    ...DOCUMENT_PAYLOAD.document,
    title: 'Test Claimants v HMRC',
    neutralCitation: '[2021] UKSC 31',
    cover: {
      lines: [
        { kind: 'term', text: 'Trinity Term' },
        { kind: 'citation', text: '[2021] UKSC 31' },
        { kind: 'appeal', text: 'On appeals from: [2010] EWCA Civ 103' },
        { kind: 'label', text: 'JUDGMENT' },
        {
          kind: 'title',
          text: 'Test Claimants (Respondents) v HMRC (Appellant)',
          parties: [
            { name: 'Test Claimants', role: 'Respondents' },
            { name: 'HMRC', role: 'Appellant' },
          ],
        },
        { kind: 'label', text: 'before' },
        { kind: 'judge', text: 'Lord Reed, President' },
        { kind: 'judge', text: 'Lord Briggs' },
        { kind: 'label', text: 'JUDGMENT GIVEN ON' },
        { kind: 'date', text: '23 July 2021' },
        { kind: 'heard', text: 'Heard on 7, 8, 9 and 10 December 2020' },
      ],
      counsel: [
        ['HMRC', 'Test Claimants'],
        ['David Ewart QC', 'Graham Aaronson QC'],
      ],
    },
    paragraphs: [
      {
        id: 's1',
        paragraphNumber: 1,
        label: '1.',
        level: 1,
        text: 'This is the third occasion on which these questions arise.',
        headings: [
          {
            kind: 'opinion',
            text: 'LORD REED AND LORD HODGE: (with whom Lord Briggs, Lord Sales and Lord Hamblen agree)',
          },
        ],
      },
      {
        id: 's2',
        paragraphNumber: 2,
        label: '2.',
        level: 1,
        text: 'The matters are dealt with in the following order:',
      },
      {
        id: 's3',
        paragraphNumber: 2,
        label: '(1)',
        level: 2,
        text: 'General introduction (paras 3-9).',
      },
      {
        id: 's4',
        paragraphNumber: 2,
        label: '(2)',
        level: 2,
        text: 'Overview of the tax provisions.',
      },
      {
        id: 's5',
        paragraphNumber: 2,
        level: 1,
        style: 'quote',
        text: '“A passage quoted from the statute.”',
      },
      {
        id: 's6',
        paragraphNumber: 3,
        label: '3.',
        level: 1,
        text: 'The group litigation was established in 2003.',
        headings: [{ kind: 'section', text: '1. General Introduction' }],
      },
      {
        id: 's7',
        paragraphNumber: 4,
        label: '4.',
        level: 1,
        text: 'I agree.',
        headings: [{ kind: 'opinion', text: 'LORD BRIGGS:' }],
      },
    ],
  },
}

function renderStructured(payload: unknown = STRUCTURED_PAYLOAD) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => jsonResponse(payload)),
  )
  return renderView()
}

describe('CaseLawDocumentView judgment structure', () => {
  it('divides the opinions and lists them with their paragraph ranges', async () => {
    renderStructured()
    await screen.findByRole('document')
    const opinion = screen.getByRole('heading', {
      level: 2,
      name: 'Lord Reed and Lord Hodge',
    })
    expect(opinion.parentElement?.textContent).toContain(
      'with whom Lord Briggs, Lord Sales and Lord Hamblen agree',
    )
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: '1. General Introduction',
      }),
    ).toBeTruthy()
    const list = screen.getByRole('list')
    const links = within(list).getAllByRole('link')
    expect(links.map((link) => link.textContent)).toEqual([
      'Lord Reed and Lord Hodge[1]–[3]',
      'Lord Briggs[4]',
    ])
    const target = links[0]?.getAttribute('href')?.slice(1) ?? ''
    expect(document.getElementById(target)?.contains(opinion)).toBe(true)
  })

  it('sets block quotes indented and smaller without a number or anchor', async () => {
    renderStructured()
    const quote = await screen.findByText(
      '“A passage quoted from the statute.”',
    )
    expect(quote.closest('span.pl-6')?.className).toContain('text-[15px]')
    expect(quote.closest('p')?.id).toBe('')
  })

  it('copies a court paragraph with its labelled sub-items and cites it as one paragraph', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    renderStructured()
    ;(
      await screen.findByRole('button', { name: 'Paragraph 2 actions' })
    ).click()
    ;(
      await screen.findByRole('menuitem', { name: 'Copy with citation' })
    ).click()
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        'The matters are dealt with in the following order:\n(1) General introduction (paras 3-9).\n(2) Overview of the tax provisions.\n“A passage quoted from the statute.”\nTest Claimants v HMRC [2021] UKSC 31 [2]',
      ),
    )
  })
})
