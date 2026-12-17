import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseAllowedOrigin } from './navigation-guard'
import {
  attachWebContentsSecurityGuards,
  buildDesktopContentSecurityPolicy,
  isAllowedPermission,
  withCspResponseHeader,
  type GuardableWebContents,
} from './security-policy'

function parseCsp(policy: string): Map<string, string> {
  return new Map(
    policy.split(';').map((entry) => {
      const trimmed = entry.trim()
      const space = trimmed.indexOf(' ')
      return space === -1
        ? [trimmed, '']
        : [trimmed.slice(0, space), trimmed.slice(space + 1)]
    }),
  )
}

describe('buildDesktopContentSecurityPolicy', () => {
  it('hardens directives and allows the packaged API origin in connect-src', () => {
    const directives = parseCsp(
      buildDesktopContentSecurityPolicy('https://app.obiter.si/api'),
    )
    expect(directives.get('default-src')).toBe("'self'")
    expect(directives.get('base-uri')).toBe("'self'")
    expect(directives.get('form-action')).toBe("'self'")
    expect(directives.get('object-src')).toBe("'none'")
    expect(directives.get('frame-ancestors')).toBe("'none'")
    expect(directives.get('script-src')).toBe(
      "'self' 'unsafe-inline' 'wasm-unsafe-eval'",
    )
    expect(directives.get('img-src')).toBe(
      "'self' data: blob: https://assets.caselaw.nationalarchives.gov.uk",
    )
    expect(directives.get('worker-src')).toBe("'self' blob:")
    expect(directives.get('connect-src')).toBe(
      "'self' blob: data: https://app.obiter.si",
    )
  })

  it('keeps connect-src scoped to self, blob, and data in dev mode or invalid origins', () => {
    for (const origin of [null, '', 'not-a-url', 'javascript:alert(1)']) {
      const directives = parseCsp(buildDesktopContentSecurityPolicy(origin))
      expect(directives.get('connect-src')).toBe("'self' blob: data:")
    }
  })
})

describe('withCspResponseHeader', () => {
  it('replaces any existing CSP header case-insensitively while preserving other headers', () => {
    const merged = withCspResponseHeader(
      {
        'content-type': ['text/html'],
        'content-security-policy': ["default-src '*'"],
      },
      "default-src 'self'",
    )
    expect(merged['content-type']).toEqual(['text/html'])
    expect(merged['content-security-policy']).toBeUndefined()
    expect(merged['Content-Security-Policy']).toEqual(["default-src 'self'"])
  })
})

describe('isAllowedPermission', () => {
  const packaged = parseAllowedOrigin('obiter://desktop-auth')

  it('allows clipboard permissions only from the allowed renderer origin', () => {
    expect(
      isAllowedPermission(
        'clipboard-read',
        packaged,
        'obiter://desktop-auth/index.html',
      ),
    ).toBe(true)
    expect(
      isAllowedPermission(
        'clipboard-sanitized-write',
        packaged,
        'obiter://desktop-auth/index.html',
      ),
    ).toBe(true)
    expect(
      isAllowedPermission(
        'clipboard-read',
        packaged,
        'https://attacker.example/page',
      ),
    ).toBe(false)
  })

  it('denies all other browser permissions by default', () => {
    for (const permission of [
      'media',
      'geolocation',
      'notifications',
      'midi',
      'hid',
      'usb',
      'serial',
      'display-capture',
      'openExternal',
      'window-management',
    ]) {
      expect(
        isAllowedPermission(
          permission,
          packaged,
          'obiter://desktop-auth/index.html',
        ),
      ).toBe(false)
    }
  })
})

describe('attachWebContentsSecurityGuards', () => {
  it('blocks webview attachment, restricts navigation, and opens only safe external URLs', () => {
    const packaged = parseAllowedOrigin('obiter://desktop-auth')
    let windowOpenHandler:
      ((details: { url: string }) => { action: 'deny' }) | null = null
    let navigateListener:
      ((event: { preventDefault: () => void }, url: string) => void) | null =
      null
    let webviewListener:
      ((event: { preventDefault: () => void }) => void) | null = null

    const stubWebContents: GuardableWebContents = {
      setWindowOpenHandler(handler) {
        windowOpenHandler = handler
      },
      on(event: string, listener: (...args: never[]) => void) {
        if (event === 'will-navigate') {
          navigateListener = listener as (
            event: { preventDefault: () => void },
            url: string,
          ) => void
        }
        if (event === 'will-attach-webview') {
          webviewListener = listener as (event: {
            preventDefault: () => void
          }) => void
        }
      },
    }

    const opened: string[] = []
    attachWebContentsSecurityGuards(stubWebContents, packaged, (url) => {
      opened.push(url)
    })

    let webviewPrevented = false
    webviewListener!({
      preventDefault: () => {
        webviewPrevented = true
      },
    })
    expect(webviewPrevented).toBe(true)

    let foreignNavPrevented = false
    navigateListener!(
      {
        preventDefault: () => {
          foreignNavPrevented = true
        },
      },
      'https://evil.example/',
    )
    expect(foreignNavPrevented).toBe(true)

    let sameOriginNavPrevented = false
    navigateListener!(
      {
        preventDefault: () => {
          sameOriginNavPrevented = true
        },
      },
      'obiter://desktop-auth/index.html',
    )
    expect(sameOriginNavPrevented).toBe(false)

    expect(windowOpenHandler!({ url: 'https://obiter.si/privacy' })).toEqual({
      action: 'deny',
    })
    expect(windowOpenHandler!({ url: 'file:///etc/passwd' })).toEqual({
      action: 'deny',
    })
    expect(opened).toEqual(['https://obiter.si/privacy'])
  })
})

describe('desktop renderer index.html CSP', () => {
  it('declares a hardened Content-Security-Policy meta tag', () => {
    const html = readFileSync(
      join(import.meta.dirname, '..', 'renderer', 'index.html'),
      'utf8',
    )
    const match = html.match(
      /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/,
    )
    expect(match).not.toBeNull()
    const directives = parseCsp(match![1]!)
    expect(directives.get('default-src')).toBe("'self'")
    expect(directives.get('base-uri')).toBe("'self'")
    expect(directives.get('form-action')).toBe("'self'")
    expect(directives.get('object-src')).toBe("'none'")
    expect(directives.get('img-src')).toBe(
      "'self' data: blob: https://assets.caselaw.nationalarchives.gov.uk",
    )
    expect(directives.get('worker-src')).toBe("'self' blob:")
    expect(directives.has('frame-ancestors')).toBe(false)
  })
})
