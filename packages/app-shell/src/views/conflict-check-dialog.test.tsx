import '@obiter/test-dom'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../scripts/test/vitest-compat'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const mocks = vi.hoisted(() => ({
  apiFetchValidated: vi.fn(),
}))

const apiModule = { ...(await import('../api')) }
mock.module('../api', () => ({
  ...apiModule,
  apiFetchValidated: mocks.apiFetchValidated,
}))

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
      to && params ? to.replace('$matterId', params.matterId ?? '') : to
    return (
      <a href={href} className={className}>
        {children}
      </a>
    )
  },
}))

const { ConflictCheckDialog } = await import('./conflict-check-dialog')

function renderWithQuery(node: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>{node}</QueryClientProvider>,
  )
}

beforeEach(() => {
  mocks.apiFetchValidated.mockReset()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('ConflictCheckDialog', () => {
  it('renders hidden matches as plain text without a restricted route link or an epoch date', async () => {
    mocks.apiFetchValidated.mockResolvedValue({
      query: 'Acme',
      checkedAt: '2026-06-01T11:00:00Z',
      totalMatches: 2,
      matches: [
        {
          matterId: 'restricted',
          matterName: 'Restricted matter',
          clientReference: '',
          status: 'active',
          matchedFields: ['matter_name'],
          matchedSnippet: null,
          walledOff: false,
          createdAt: '1970-01-01T00:00:00Z',
        },
        {
          matterId: 'mat_walled',
          matterName: 'Walled matter',
          clientReference: '',
          status: 'active',
          matchedFields: ['matter_name'],
          matchedSnippet: null,
          walledOff: true,
          createdAt: null,
        },
      ],
    })

    const view = renderWithQuery(<ConflictCheckDialog />)
    fireEvent.click(screen.getByRole('button', { name: 'Conflict check' }))
    fireEvent.change(
      screen.getByRole('searchbox', { name: 'Conflict check search query' }),
      { target: { value: 'Acme' } },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Run check' }))

    await screen.findByText('Restricted matter')
    expect(screen.getByText('Walled matter')).toBeTruthy()
    expect(view.container.querySelector('a[href*="/matters/restricted"]')).toBe(
      null,
    )
    expect(screen.queryByText(/1970/)).toBeNull()
    expect(screen.queryByText(/1 Jan 1970/)).toBeNull()
    expect(screen.getAllByText('Date unavailable')).toHaveLength(2)
    expect(screen.getByText('Restricted matter').closest('a')).toBeNull()
    expect(screen.getByText('Walled matter').closest('a')).toBeNull()
  })

  it('keeps an accessible match linked to its matter and shows a real date', async () => {
    mocks.apiFetchValidated.mockResolvedValue({
      query: 'Meridian',
      checkedAt: '2026-06-01T11:00:00Z',
      totalMatches: 1,
      matches: [
        {
          matterId: 'mat_1',
          matterName: 'Meridian Deal',
          clientReference: 'MER-1',
          status: 'active',
          matchedFields: ['matter_name'],
          matchedSnippet: null,
          walledOff: false,
          createdAt: '2026-05-01T09:00:00Z',
        },
      ],
    })

    const view = renderWithQuery(<ConflictCheckDialog />)
    fireEvent.click(screen.getByRole('button', { name: 'Conflict check' }))
    fireEvent.change(
      screen.getByRole('searchbox', { name: 'Conflict check search query' }),
      { target: { value: 'Meridian' } },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Run check' }))

    const link = await screen.findByRole('link', { name: 'Meridian Deal' })
    expect(link.getAttribute('href')).toBe('/matters/mat_1')
    expect(screen.getByText(/1 May 2026/)).toBeTruthy()
    expect(view.container.querySelector('a[href*="/matters/restricted"]')).toBe(
      null,
    )
  })
})
