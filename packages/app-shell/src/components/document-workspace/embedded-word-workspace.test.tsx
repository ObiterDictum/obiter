import '@obiter/test-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'bun:test'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { ToastProvider } from '@obiter/ui'
import { setPreferredEditor } from '../../preferred-editor'
import EmbeddedWordWorkspace from './embedded-word-workspace'

describe('EmbeddedWordWorkspace', () => {
  beforeEach(() => {
    window.localStorage.clear()
    setPreferredEditor('word')
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('shows a loading state while fetching the immutable docx bytes', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(((
      input: RequestInfo | URL,
    ) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.includes('/api/me')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              user: { id: 'usr_1', name: 'A. Counsel', email: 'a@firm.test' },
              organisation: null,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        )
      }
      return new Promise(() => undefined)
    }) as typeof fetch)
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <EmbeddedWordWorkspace
            documentId="doc-1"
            versionId="ver-1"
            versionNumber={2}
            matterId="mat-1"
            filename="service-agreement.docx"
          />
        </ToastProvider>
      </QueryClientProvider>,
    )

    expect(await screen.findByLabelText('Loading Word document')).toBeTruthy()
    expect(
      screen.queryByRole('button', { name: 'Switch to Obiter Editor' }),
    ).toBeNull()
  })
})
