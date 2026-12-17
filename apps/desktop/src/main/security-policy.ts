import {
  isAllowedNavigation,
  isSafeExternalUrl,
  type AllowedOrigin,
} from './navigation-guard'

const ALLOWED_DESKTOP_PERMISSIONS = new Set([
  'clipboard-read',
  'clipboard-sanitized-write',
])

export function buildDesktopContentSecurityPolicy(
  apiOrigin: string | null,
): string {
  const connectSources = ["'self'", 'blob:', 'data:']
  if (apiOrigin) {
    try {
      const parsed = new URL(apiOrigin)
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        connectSources.push(parsed.origin)
      }
    } catch {}
  }

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://assets.caselaw.nationalarchives.gov.uk",
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    `connect-src ${connectSources.join(' ')}`,
  ].join('; ')
}

export function withCspResponseHeader(
  responseHeaders: Record<string, string[]> | undefined,
  csp: string,
) {
  const entries: [string, string[]][] = Object.entries(
    responseHeaders ?? {},
  ).filter(([key]) => key.toLowerCase() !== 'content-security-policy')
  entries.push(['Content-Security-Policy', [csp]])
  return Object.fromEntries(entries)
}

export function isAllowedPermission(
  permission: string,
  allowedOrigin: AllowedOrigin | null,
  requestingUrl: string,
): boolean {
  return (
    ALLOWED_DESKTOP_PERMISSIONS.has(permission) &&
    isAllowedNavigation(allowedOrigin, requestingUrl)
  )
}

export interface GuardableWebContents {
  setWindowOpenHandler: (
    handler: (details: { url: string }) => { action: 'deny' },
  ) => void
  on(
    event: 'will-navigate',
    listener: (event: { preventDefault: () => void }, url: string) => void,
  ): void
  on(
    event: 'will-attach-webview',
    listener: (event: { preventDefault: () => void }) => void,
  ): void
}

export function attachWebContentsSecurityGuards(
  webContents: GuardableWebContents,
  allowedOrigin: AllowedOrigin | null,
  openExternal: (url: string) => Promise<void> | void,
): void {
  webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) void openExternal(url)
    return { action: 'deny' }
  })

  webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigation(allowedOrigin, url)) {
      event.preventDefault()
    }
  })

  webContents.on('will-attach-webview', (event) => {
    event.preventDefault()
  })
}
