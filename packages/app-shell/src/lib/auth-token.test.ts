import '@obiter/test-dom'
import { afterEach, describe, expect, it } from 'bun:test'
import { vi } from '../../../../scripts/test/vitest-compat'

let moduleGen = 0

const bridge = {
  platform: 'desktop' as const,
  shellVersion: 'test',
  apiOrigin: null,
  getAuthToken: vi.fn<() => Promise<string | null>>(),
  setAuthToken: vi.fn<(token: string) => Promise<void>>(),
  clearAuthToken: vi.fn<() => Promise<void>>(),
}

afterEach(() => {
  moduleGen++
  vi.clearAllMocks()
  delete (window as Window & { obiterDesktop?: typeof bridge }).obiterDesktop
})

async function loadTokenModule() {
  return import(`./auth-token?gen=${moduleGen}`)
}

describe('desktop auth token', () => {
  it('clears renderer memory and main-process persistence', async () => {
    bridge.getAuthToken.mockResolvedValue('token_123')
    bridge.clearAuthToken.mockResolvedValue(undefined)
    ;(window as Window & { obiterDesktop?: typeof bridge }).obiterDesktop =
      bridge
    const { clearDesktopAuthToken, getDesktopAuthToken } =
      await loadTokenModule()

    await getDesktopAuthToken()
    await clearDesktopAuthToken()

    await expect(getDesktopAuthToken()).resolves.toBeNull()
    expect(bridge.clearAuthToken).toHaveBeenCalledOnce()
  })

  it('a stale load resolving after a newer set does not overwrite the set value', async () => {
    let resolveLoad: (value: string | null) => void = () => {}
    bridge.getAuthToken.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLoad = resolve
        }),
    )
    bridge.setAuthToken.mockResolvedValue(undefined)
    ;(window as Window & { obiterDesktop?: typeof bridge }).obiterDesktop =
      bridge
    const { getDesktopAuthToken, setDesktopAuthToken } = await loadTokenModule()

    const firstRead = getDesktopAuthToken()
    await setDesktopAuthToken('token_authoritative')
    resolveLoad('token_stale')
    await firstRead

    await expect(getDesktopAuthToken()).resolves.toBe('token_authoritative')
  })
})
