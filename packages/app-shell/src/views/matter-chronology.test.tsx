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
  }: {
    children?: React.ReactNode
    className?: string
  }) => <a className={className}>{children}</a>,
}))

const { MatterChronologySection } = await import('./matter-chronology')

const SAMPLE_RESPONSE = {
  events: [
    {
      id: 'chr_1',
      matterId: 'mtr_1',
      eventDate: '2026-05-12',
      datePrecision: 'exact',
      category: 'correspondence',
      title: 'Termination notice served',
      summary: 'Written 30-day termination notice under clause 14.',
      uncertain: false,
      uncertaintyNote: null,
      sourceDocumentId: 'doc_1',
      sourceVersionId: 'ver_1',
      sourceDocumentName: 'Termination Notice.docx',
      sourceExcerpt: 'On 12 May 2026, Acme Holdings Ltd gave notice.',
      origin: 'extracted',
      createdAt: '2026-06-18T12:00:00Z',
      updatedAt: '2026-06-18T12:00:00Z',
    },
    {
      id: 'chr_2',
      matterId: 'mtr_1',
      eventDate: '2026-07-01',
      datePrecision: 'approximate',
      category: 'deadline',
      title: 'Defence filing deadline',
      summary: null,
      uncertain: true,
      uncertaintyNote: 'Subject to 14-day extension request.',
      sourceDocumentId: null,
      sourceVersionId: null,
      sourceDocumentName: null,
      sourceExcerpt: null,
      origin: 'manual',
      createdAt: '2026-06-18T12:05:00Z',
      updatedAt: '2026-06-18T12:05:00Z',
    },
  ],
  entities: [
    {
      id: 'ent_1',
      matterId: 'mtr_1',
      name: 'Sarah Jenkins',
      kind: 'person',
      role: 'Commercial Director (Claimant)',
      notes: 'Signed the supply agreement.',
      sourceDocumentId: 'doc_1',
      sourceVersionId: 'ver_1',
      sourceDocumentName: 'Termination Notice.docx',
      sourceExcerpt: 'Signed by Sarah Jenkins.',
      origin: 'extracted',
      createdAt: '2026-06-18T12:00:00Z',
      updatedAt: '2026-06-18T12:00:00Z',
    },
  ],
}

afterEach(() => {
  cleanup()
  mock.restore()
})

describe('MatterChronologySection', () => {
  it('renders chronology events with source citations, uncertainty badges, and switches to Dramatis personae', async () => {
    spyOn(globalThis, 'fetch').mockImplementation(
      Object.assign(async () => Response.json(SAMPLE_RESPONSE), {
        preconnect: globalThis.fetch.preconnect,
      }),
    )

    render(
      <ToastProvider>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <MatterChronologySection matterId="mtr_1" />
        </QueryClientProvider>
      </ToastProvider>,
    )

    expect(await screen.findByText('Termination notice served')).toBeTruthy()
    expect(screen.getByText('Termination Notice.docx')).toBeTruthy()
    expect(screen.getByText('Uncertain')).toBeTruthy()
    expect(
      screen.getByText('Subject to 14-day extension request.'),
    ).toBeTruthy()

    fireEvent.click(screen.getByRole('tab', { name: /Dramatis personae/ }))
    await waitFor(() => expect(screen.getByText('Sarah Jenkins')).toBeTruthy())
    expect(screen.getByText('Commercial Director (Claimant)')).toBeTruthy()
  })
})
