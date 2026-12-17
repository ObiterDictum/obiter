import type { AppPlatform } from '@obiter/contracts'

export interface WordRoundtripOpenInput {
  documentId: string
  versionId: string
  filename: string
  baseSha256: string
  bytesBase64: string
}

export interface WordRoundtripSession {
  sessionId: string
  documentId: string
  baseVersionId: string
  baseSha256: string
  filename: string
}

export interface WordRoundtripSaveEvent {
  sessionId: string
  documentId: string
  baseVersionId: string
  baseSha256: string
  newSha256: string
  filename: string
  bytesBase64: string
  savedAt: string
}

export interface DesktopBridge {
  onMainError?(
    listener: (error: { kind: string; message: string; stack: string }) => void,
  ): () => void
  platform: 'desktop'
  osPlatform: string
  shellVersion: string
  apiOrigin: string | null
  getAuthToken(): Promise<string | null>
  setAuthToken(token: string): Promise<void>
  clearAuthToken(): Promise<void>
  getPersonalStoreKey(): Promise<string | null>
  onUpdateReady(listener: () => void): () => void
  restartToUpdate(): Promise<void>
  openInWord?(input: WordRoundtripOpenInput): Promise<WordRoundtripSession>
  closeWordSession?(sessionId: string): Promise<void>
  onWordDocumentSaved?(
    listener: (event: WordRoundtripSaveEvent) => void,
  ): () => void
}

export function readDesktopBridge(): DesktopBridge | undefined {
  if (typeof window === 'undefined') {
    return undefined
  }

  // SAFETY: window.obiterDesktop is set only by the desktop preload (apps/desktop/src/preload) matching DesktopBridge; web and SSR have no bridge, so the read is undefined and returned as-is.
  const bridge = (
    window as Window &
      typeof globalThis & {
        obiterDesktop?: DesktopBridge
      }
  ).obiterDesktop
  return bridge
}

export function hasDarwinWindowControls(platform: AppPlatform): boolean {
  if (platform !== 'desktop') return false
  return readDesktopBridge()?.osPlatform === 'darwin'
}
