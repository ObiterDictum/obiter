import '@obiter/test-dom'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import type { RedactedCopy } from '@obiter/contracts'

const edits = vi.hoisted(() => ({ useMakeEditableCopy: vi.fn() }))

const documentsModule = { ...(await import('../../documents')) }
const documentsModuleKeys = Object.fromEntries(
  Object.keys(await import('../../documents')).map((key) => [key, undefined]),
)
mock.module('../../documents', () =>
  Object.assign(
    { ...documentsModuleKeys },
    (() => ({
      ...documentsModule,
      useMakeEditableCopy: edits.useMakeEditableCopy,
    }))(),
  ),
)

const { RedactedCopyNotice } = await import('./redacted-copy-notice')

async function renderNotice(copy: RedactedCopy, canMakeEditableCopy = false) {
  const rootRoute = createRootRoute()
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({
        getParentRoute: () => rootRoute,
        path: '/',
        component: () => (
          <>
            <span>ready</span>
            <RedactedCopyNotice
              documentId="doc_2"
              fileType="docx"
              copy={copy}
              canMakeEditableCopy={canMakeEditableCopy}
            />
          </>
        ),
      }),
      createRoute({
        getParentRoute: () => rootRoute,
        path: '/matters/$matterId/documents/$documentId',
        component: () => <div>document page</div>,
      }),
      createRoute({
        getParentRoute: () => rootRoute,
        path: '/redact/$runId',
        component: () => <div>run page</div>,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  await screen.findByText('ready')
}

const redactedCopy: RedactedCopy = {
  kind: 'redacted',
  readOnly: true,
  disclosureSafe: false,
  source: {
    runId: 'red_1',
    document: { matterId: 'mtr_1', documentId: 'doc_1' },
  },
}

beforeEach(() => {
  edits.useMakeEditableCopy.mockReturnValue({
    mutate: vi.fn(),
    isPending: false,
    error: null,
  })
})

afterEach(cleanup)

describe('a read-only redacted copy', () => {
  it('links to the original and its redaction only when the server names them', async () => {
    await renderNotice(redactedCopy)
    expect(
      screen
        .getByRole('link', { name: 'Original document' })
        .getAttribute('href'),
    ).toBe('/matters/mtr_1/documents/doc_1')
    expect(
      screen.getByRole('link', { name: 'Redaction run' }).getAttribute('href'),
    ).toBe('/redact/red_1')
  })

  it('shows nothing at all about the original when the server sends no source', async () => {
    await renderNotice({
      kind: 'redacted',
      readOnly: true,
      disclosureSafe: false,
    })
    const region = screen.getByRole('region', { name: 'Redacted copy' })
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.queryByText(/original/iu)).toBeNull()
    expect(screen.queryByText(/redaction run/iu)).toBeNull()
    const gaps = [...region.querySelectorAll('div')].filter(
      (node) => node.childElementCount === 0 && !node.textContent,
    )
    expect(gaps).toHaveLength(0)
  })

  it('warns that a Word copy is not safe to disclose and points to the PDF', async () => {
    await renderNotice(redactedCopy)
    expect(
      screen.getByText(
        'A Word copy is not safe to disclose. Send the PDF instead.',
      ),
    ).toBeTruthy()
  })

  it('makes an editable copy and opens it', async () => {
    edits.useMakeEditableCopy.mockReturnValue({
      isPending: false,
      error: null,
      mutate: (
        _input: unknown,
        options: { onSuccess: (result: unknown) => void },
      ) =>
        options.onSuccess({
          matterId: 'mtr_1',
          documentId: 'doc_9',
          versionId: 'ver_9',
          versionNumber: 1,
        }),
    })
    await renderNotice(redactedCopy, true)
    fireEvent.click(
      screen.getByRole('button', { name: 'Make an editable copy' }),
    )
    expect(await screen.findByText('document page')).toBeTruthy()
  })
})

describe('a pseudonymised copy', () => {
  it('is labelled reversible, never as redacted', async () => {
    await renderNotice({ ...redactedCopy, kind: 'pseudonymised' })
    expect(
      screen.getByRole('heading', { name: 'Pseudonymised copy' }),
    ).toBeTruthy()
    expect(screen.getByText('Read-only')).toBeTruthy()
    expect(screen.getByText('Reversible, not disclosure-safe')).toBeTruthy()
    expect(
      screen.getByText(
        'Reversible: the token map puts every name back, so never send this copy out.',
      ),
    ).toBeTruthy()
    expect(screen.queryByText(/redacted/iu)).toBeNull()
  })
})
