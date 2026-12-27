import '@obiter/test-dom'
import { describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../scripts/test/vitest-compat'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import type { MeResponse } from '@obiter/contracts'

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }))

const apiKeys = Object.fromEntries(
  Object.keys(await import('./api')).map((key) => [key, undefined]),
)
mock.module('./api', () => Object.assign({ ...apiKeys }, api))

const { useCreateOrganisation } = await import('./current-user')

const ORGLESS_ME: MeResponse = {
  user: { id: 'usr_1', email: 'lex@obiter.dev', name: 'Lex', role: null },
  organisation: null,
}

function createWrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

describe('useCreateOrganisation', () => {
  it('updates the current-user cache immediately with the created organisation', async () => {
    const client = new QueryClient()
    client.setQueryData(['current-user'], ORGLESS_ME)
    api.apiFetch.mockResolvedValueOnce({
      organisation: { id: 'org_new', name: 'Acme Law', plan: 'private_beta' },
    })

    const { result } = renderHook(() => useCreateOrganisation(), {
      wrapper: createWrapper(client),
    })

    await act(async () => {
      const org = await result.current.mutateAsync({ name: 'Acme Law' })
      expect(org).toMatchObject({ id: 'org_new', name: 'Acme Law' })
    })

    await waitFor(() => {
      const cached = client.getQueryData<MeResponse>(['current-user'])
      expect(cached?.organisation).toMatchObject({
        id: 'org_new',
        name: 'Acme Law',
      })
      expect(cached?.user.role).toBe('owner')
    })
  })
})
