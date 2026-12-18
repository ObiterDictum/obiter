import '@obiter/test-dom'
import { afterEach, describe, expect, it, mock, spyOn } from 'bun:test'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '@obiter/ui'

mock.module('@tanstack/react-router', () => ({
  Link: ({
    children,
    className,
    to,
    params,
  }: {
    children?: React.ReactNode
    className?: string
    to?: string
    params?: Record<string, string>
  }) => {
    const href =
      to && params
        ? to
            .replace('$matterId', params.matterId ?? '')
            .replace('$documentId', params.documentId ?? '')
        : to
    return (
      <a href={href} className={className}>
        {children}
      </a>
    )
  },
}))

const { MatterTabularReviewSection } = await import('./matter-tabular-review')

const MATRIX_ONE = {
  id: 'mat_1',
  matterId: 'mtr_1',
  name: 'Commercial Contracts Review',
  description: 'Key risk clauses across active supplier agreements.',
  columns: [
    {
      id: 'col_1',
      key: 'governing_law',
      label: 'Governing law',
      prompt: 'Which jurisdiction governs the agreement?',
    },
    {
      id: 'col_2',
      key: 'liability_cap',
      label: 'Liability cap',
      prompt: 'What is the aggregate liability cap?',
    },
    {
      id: 'col_3',
      key: 'auto_renewal',
      label: 'Auto-renewal',
      prompt: 'Does the agreement auto-renew?',
    },
  ],
  documentCount: 2,
  createdAt: '2026-06-18T10:00:00.000Z',
  updatedAt: '2026-06-18T10:05:00.000Z',
}

const MATRIX_ONE_CELLS = [
  {
    id: 'cell_1',
    columnKey: 'governing_law',
    documentId: 'doc_1',
    versionId: 'ver_1',
    documentName: 'Apex Cloud MSA.docx',
    value: 'England and Wales',
    status: 'extracted',
    sourceExcerpt:
      'This Agreement shall be governed by the laws of England and Wales.',
    sourceReference: 'Clause 18.1',
  },
  {
    id: 'cell_2',
    columnKey: 'liability_cap',
    documentId: 'doc_1',
    versionId: 'ver_1',
    documentName: 'Apex Cloud MSA.docx',
    value: '12 months fees paid',
    status: 'uncertain',
    sourceExcerpt:
      'Aggregate liability shall not exceed fees paid in the preceding 12 months, subject to Schedule 4.',
    sourceReference: 'Clause 12.2',
  },
  {
    id: 'cell_3',
    columnKey: 'auto_renewal',
    documentId: 'doc_1',
    versionId: 'ver_1',
    documentName: 'Apex Cloud MSA.docx',
    value: null,
    status: 'not_found',
    sourceExcerpt: null,
    sourceReference: null,
  },
]

function renderSection() {
  return render(
    <ToastProvider>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <MatterTabularReviewSection matterId="mtr_1" />
      </QueryClientProvider>
    </ToastProvider>,
  )
}

afterEach(() => {
  cleanup()
  mock.restore()
})

describe('MatterTabularReviewSection', () => {
  it('renders matrix grid cells with citations, uncertainty badge, and not stated state', async () => {
    spyOn(globalThis, 'fetch').mockImplementation(
      Object.assign(
        async (input: RequestInfo | URL) => {
          const url = String(input)
          if (url.endsWith('/api/matters/mtr_1/tabular-reviews')) {
            return Response.json({ matrices: [MATRIX_ONE] })
          }
          if (url.endsWith('/api/matters/mtr_1/tabular-reviews/mat_1')) {
            return Response.json({
              matrix: MATRIX_ONE,
              cells: MATRIX_ONE_CELLS,
            })
          }
          return new Response('Not found', { status: 404 })
        },
        { preconnect: globalThis.fetch.preconnect },
      ),
    )

    renderSection()

    expect(await screen.findByText('England and Wales')).toBeTruthy()
    expect(screen.getByText('12 months fees paid')).toBeTruthy()
    expect(screen.getByText('Uncertain')).toBeTruthy()
    expect(screen.getByText('Not stated')).toBeTruthy()

    const citationLink = screen.getByRole('link', { name: 'Clause 18.1' })
    expect(citationLink.getAttribute('href')).toBe(
      '/matters/mtr_1/documents/doc_1',
    )
  })

  it('triggers extraction and creates a new matrix from a preset template', async () => {
    let runCalled = false
    let createPayload: unknown = null

    const createdMatrix = {
      id: 'mat_2',
      matterId: 'mtr_1',
      name: 'Commercial Lease Schedule',
      description:
        'Extract term dates, rent review, break clauses, and alienation terms across property leases.',
      columns: [
        {
          id: 'col_l1',
          key: 'term_break_date',
          label: 'Term & break date',
          prompt:
            'What is the lease term and any tenant or landlord break date?',
        },
      ],
      documentCount: 0,
      createdAt: '2026-06-18T11:00:00.000Z',
      updatedAt: '2026-06-18T11:00:00.000Z',
    }

    const matrices = [MATRIX_ONE]

    spyOn(globalThis, 'fetch').mockImplementation(
      Object.assign(
        async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input)
          const method = init?.method ?? 'GET'

          if (
            method === 'GET' &&
            url.endsWith('/api/matters/mtr_1/tabular-reviews')
          ) {
            return Response.json({ matrices })
          }
          if (
            method === 'GET' &&
            url.endsWith('/api/matters/mtr_1/tabular-reviews/mat_1')
          ) {
            return Response.json({
              matrix: MATRIX_ONE,
              cells: MATRIX_ONE_CELLS,
            })
          }
          if (
            method === 'POST' &&
            url.endsWith('/api/matters/mtr_1/tabular-reviews/mat_1/run')
          ) {
            runCalled = true
            return Response.json({
              matrix: MATRIX_ONE,
              cells: MATRIX_ONE_CELLS,
              documentsScanned: 2,
            })
          }
          if (
            method === 'POST' &&
            url.endsWith('/api/matters/mtr_1/tabular-reviews')
          ) {
            createPayload = JSON.parse(String(init?.body ?? '{}'))
            matrices.push(createdMatrix)
            return Response.json({
              matrix: createdMatrix,
              cells: [],
            })
          }
          if (
            method === 'GET' &&
            url.endsWith('/api/matters/mtr_1/tabular-reviews/mat_2')
          ) {
            return Response.json({
              matrix: createdMatrix,
              cells: [],
            })
          }
          return new Response('Not found', { status: 404 })
        },
        { preconnect: globalThis.fetch.preconnect },
      ),
    )

    renderSection()

    expect(await screen.findByText('England and Wales')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Run extraction/ }))
    await waitFor(() => expect(runCalled).toBe(true))

    fireEvent.click(screen.getByRole('button', { name: /New matrix/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Leases' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create matrix' }))

    await waitFor(() => expect(createPayload).not.toBeNull())
    expect((createPayload as { name: string }).name).toBe(
      'Commercial Lease Schedule',
    )
    expect(await screen.findByText('No extracted rows yet')).toBeTruthy()
  })
})
