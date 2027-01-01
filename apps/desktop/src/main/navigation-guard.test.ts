import { describe, expect, it } from 'bun:test'
import {
  isAllowedNavigation,
  isSafeExternalUrl,
  parseAllowedOrigin,
} from './navigation-guard'

describe('isAllowedNavigation', () => {
  const packaged = parseAllowedOrigin('obiter://desktop-auth')

  it('parses the packaged obiter origin without collapsing to a null origin', () => {
    expect(packaged).toEqual({ protocol: 'obiter:', host: 'desktop-auth' })
  })

  it('allows the packaged origin to navigate to itself', () => {
    expect(
      isAllowedNavigation(packaged, 'obiter://desktop-auth/index.html'),
    ).toBe(true)
    expect(
      isAllowedNavigation(packaged, 'obiter://desktop-auth/assets/app.js'),
    ).toBe(true)
  })

  it('denies a file:// navigation (the null-origin trap)', () => {
    expect(isAllowedNavigation(packaged, 'file:///Windows/system.ini')).toBe(
      false,
    )
  })

  it('denies a foreign custom scheme that shares the "null" origin', () => {
    expect(isAllowedNavigation(packaged, 'evil://desktop-auth/x')).toBe(false)
  })

  it('denies the right scheme on the wrong host', () => {
    expect(isAllowedNavigation(packaged, 'obiter://other-host/x')).toBe(false)
  })

  it('fails closed when the allowlist itself failed to parse', () => {
    expect(isAllowedNavigation(null, 'obiter://desktop-auth/index.html')).toBe(
      false,
    )
  })
})

describe('isSafeExternalUrl', () => {
  it('refuses local files, scripts and OS protocol handlers', () => {
    for (const url of [
      'file:///C:/Windows/System32/calc.exe',
      'javascript:alert(1)',
      'ms-msdt:/id PCWDiagnostic',
      'search-ms:query=x',
      'obiter://desktop-auth/index.html',
      'smb://attacker/share',
      'data:text/html,<script>1</script>',
    ]) {
      expect(isSafeExternalUrl(url)).toBe(false)
    }
  })
})
