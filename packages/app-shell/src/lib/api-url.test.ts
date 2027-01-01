import '@obiter/test-dom'
import { afterEach, describe, expect, it } from 'bun:test'
import { apiUrl } from './api-url'
import type { DesktopBridge } from './desktop-bridge'

type WindowWithBridge = Window & { obiterDesktop?: DesktopBridge }

describe('apiUrl', () => {
  afterEach(() => {
    delete (window as WindowWithBridge).obiterDesktop
  })

  it('returns an absolute URL against the packaged origin when the bridge exposes one', () => {
    Object.defineProperty(window as WindowWithBridge, 'obiterDesktop', {
      value: {
        apiOrigin: 'https://api.obiter.dev',
        platform: 'desktop',
        shellVersion: 'x',
      },
      configurable: true,
    })

    expect(apiUrl('/api/matters')).toBe('https://api.obiter.dev/api/matters')
  })
})
