import '@obiter/test-dom'
import { QueryClient } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import { expect, it } from 'bun:test'
import { vi } from '../../../scripts/test/vitest-compat'
import {
  createWrapper,
  useAuth,
  useSession,
  signOutFn,
  refetch,
} from './auth-test-support'
import { currentUserQueryOptions } from './current-user'
import {
  beginDraftSignOut,
  useClosedDraftSession,
} from './document-draft-session'
import { resumeDocumentDraftWrites } from './document-draft-identity'
import { writeDocumentDraft } from './document-draft-store'
import {
  MapStorage,
  scope,
  stateWithText,
} from './document-draft-store-test-support'

it('removes only the interrupted revision when sign-out races a payload write', () => {
  const tab = renderHook(() => useClosedDraftSession('session-write'), {
    wrapper: createWrapper(new QueryClient()),
  })
  try {
    for (const replacement of [null, 'newer revision']) {
      const storage = new MapStorage()
      storage.setItem = (key, value) => {
        window.localStorage.setItem('obiter.signed-out.session-write', 'closed')
        storage.entries.set(key, replacement ?? value)
      }
      expect(
        writeDocumentDraft(storage, scope, {
          baseVersionId: 'v1',
          state: stateWithText('Synthetic'),
          held: [],
        }),
      ).toBe(false)
      expect([...storage.entries.values()]).toEqual(
        replacement ? [replacement] : [],
      )
      window.localStorage.clear()
    }
  } finally {
    tab.unmount()
    window.localStorage.clear()
  }
})

it('recovers abandoned sign-out only after a fresh account check past its deadline', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const tab = renderHook(() => useClosedDraftSession('session-crash'), {
    wrapper: createWrapper(client),
  })
  const clock = vi.spyOn(Date, 'now').mockReturnValue(100000)
  const account = () =>
    Promise.resolve(Response.json({ user: { id: scope.userId } }))
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockReturnValueOnce(account())
    .mockReturnValueOnce(account())
  const key = 'obiter.signed-out.session-crash'
  try {
    act(() => {
      beginDraftSignOut('session-crash')
    })
    await expect(client.fetchQuery(currentUserQueryOptions())).rejects.toThrow(
      'session changed',
    )
    clock.mockReturnValue(131000)
    expect(window.localStorage.getItem(key)).toBeTruthy()
    await client.fetchQuery(currentUserQueryOptions())
    expect(window.localStorage.getItem(key)).toBeNull()
  } finally {
    clock.mockRestore()
    fetch.mockRestore()
    tab.unmount()
    window.localStorage.clear()
  }
})

it('fences the second tab before storage notification and rejects a delayed account response after sign-out', async () => {
  const client = new QueryClient()
  const second = renderHook(() => useClosedDraftSession('session-a'), {
    wrapper: createWrapper(client),
  })
  const key = 'obiter.signed-out.session-a'
  const write = () =>
    writeDocumentDraft(window.localStorage, scope, {
      baseVersionId: 'v1',
      state: stateWithText('Unsaved'),
      held: [],
    })
  let release: (value: Response) => void = () => {
    throw new Error('Pending request was not created')
  }
  const delayed = new Promise<Response>((resolve) => {
    release = resolve
  })
  const fetch = vi.spyOn(globalThis, 'fetch').mockReturnValue(delayed)
  try {
    expect(write()).toBe(true)
    const request = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    }).fetchQuery(currentUserQueryOptions())
    window.localStorage.setItem(key, 'pending')
    expect(write()).toBe(false)
    window.localStorage.setItem(key, 'closed')
    act(() => {
      window.dispatchEvent(
        new window.StorageEvent('storage', { key, newValue: 'closed' }),
      )
    })
    expect(second.result.current).toBe(true)
    release(Response.json({ user: { id: scope.userId } }))
    await expect(request).rejects.toThrow('session changed')
    expect(write()).toBe(false)
  } finally {
    second.unmount()
    fetch.mockRestore()
    window.localStorage.clear()
  }
})

it('blocks the mounted editor before the sign-out request resolves and restores access on failure', async () => {
  useSession.mockReturnValue({
    data: { session: { id: 'session-b' }, user: { id: scope.userId } },
    refetch,
    isPending: false,
  })
  const first = renderHook(() => useAuth(), {
    wrapper: createWrapper(new QueryClient()),
  })
  const second = renderHook(() => useClosedDraftSession('session-b'), {
    wrapper: createWrapper(new QueryClient()),
  })
  const write = () =>
    writeDocumentDraft(window.localStorage, scope, {
      baseVersionId: 'v1',
      state: stateWithText('Synthetic'),
      held: [],
    })
  try {
    expect(write()).toBe(true)
    signOutFn.mockImplementationOnce(async () => {
      expect(write()).toBe(false)
      return { error: { message: 'Offline' } }
    })
    await expect(first.result.current.signOut()).rejects.toThrow('Offline')
    expect(write()).toBe(true)
    signOutFn.mockResolvedValueOnce({})
    refetch.mockResolvedValueOnce(undefined)
    await act(async () => first.result.current.signOut())
    expect(second.result.current).toBe(true)
    expect(write()).toBe(false)
    expect(JSON.stringify(window.localStorage)).not.toContain('Synthetic')
  } finally {
    first.unmount()
    resumeDocumentDraftWrites()
    second.unmount()
    window.localStorage.clear()
  }
})
