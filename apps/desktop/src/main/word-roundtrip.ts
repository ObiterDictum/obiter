import { createHash, randomUUID } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  watch,
  writeFileSync,
  type FSWatcher,
} from 'node:fs'
import { basename, join } from 'node:path'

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

interface ActiveSession {
  sessionId: string
  documentId: string
  baseVersionId: string
  baseSha256: string
  lastEmittedSha256: string
  filename: string
  sessionDir: string
  filePath: string
  watcher: FSWatcher
  debounceTimer: ReturnType<typeof setTimeout> | null
}

function sha256Hex(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex')
}

export function sanitiseWordFilename(rawFilename: string): string {
  const leaf = basename(rawFilename.replaceAll('\\', '/')).trim()
  const cleaned = leaf
    .replaceAll(/[^a-zA-Z0-9._ -]/g, '_')
    .replace(/^\.+/, '')
    .trim()
  const base = cleaned.length > 0 ? cleaned : 'document.docx'
  return base.toLowerCase().endsWith('.docx') ? base : `${base}.docx`
}

export function isWordTempFilename(
  filename: string | null | undefined,
): boolean {
  if (!filename) return false
  const leaf = basename(filename)
  return (
    leaf.startsWith('~$') ||
    leaf.startsWith('.~') ||
    leaf.endsWith('.tmp') ||
    leaf.endsWith('.TMP')
  )
}

export class DesktopWordRoundtripManager {
  private readonly sessions = new Map<string, ActiveSession>()
  private readonly rootDir: string
  private readonly openPath: (filePath: string) => Promise<string>
  private readonly onSaved: (event: WordRoundtripSaveEvent) => void
  private readonly debounceMs: number

  constructor(options: {
    rootDir: string
    openPath: (filePath: string) => Promise<string>
    onSaved: (event: WordRoundtripSaveEvent) => void
    debounceMs?: number
  }) {
    this.rootDir = options.rootDir
    this.openPath = options.openPath
    this.onSaved = options.onSaved
    this.debounceMs = options.debounceMs ?? 400
  }

  async openDocument(
    input: WordRoundtripOpenInput,
  ): Promise<WordRoundtripSession> {
    if (!input.documentId.trim() || !input.versionId.trim()) {
      throw new Error('Document and version identifiers are required.')
    }
    const bytes = Buffer.from(input.bytesBase64, 'base64')
    if (bytes.length === 0) {
      throw new Error('Document content is empty.')
    }
    const actualSha256 = sha256Hex(bytes)
    if (
      input.baseSha256.trim().length > 0 &&
      actualSha256 !== input.baseSha256.trim().toLowerCase()
    ) {
      throw new Error(
        'Downloaded document checksum did not match the expected version SHA-256.',
      )
    }

    const sessionId = randomUUID()
    const filename = sanitiseWordFilename(input.filename)
    const sessionDir = join(this.rootDir, sessionId)
    const filePath = join(sessionDir, filename)

    mkdirSync(sessionDir, { recursive: true, mode: 0o700 })
    writeFileSync(filePath, bytes, { mode: 0o600 })

    const openError = await this.openPath(filePath)
    if (openError && openError.trim().length > 0) {
      rmSync(sessionDir, { recursive: true, force: true })
      throw new Error(`Could not open document in Word: ${openError}`)
    }

    const watcher = watch(sessionDir, (_eventType, changedName) => {
      if (typeof changedName === 'string' && isWordTempFilename(changedName)) {
        return
      }
      this.scheduleCheck(sessionId)
    })

    const session: ActiveSession = {
      sessionId,
      documentId: input.documentId,
      baseVersionId: input.versionId,
      baseSha256: actualSha256,
      lastEmittedSha256: actualSha256,
      filename,
      sessionDir,
      filePath,
      watcher,
      debounceTimer: null,
    }
    this.sessions.set(sessionId, session)

    return {
      sessionId,
      documentId: session.documentId,
      baseVersionId: session.baseVersionId,
      baseSha256: session.baseSha256,
      filename: session.filename,
    }
  }

  private scheduleCheck(sessionId: string) {
    const session = this.sessions.get(sessionId)
    if (!session) return
    if (session.debounceTimer) clearTimeout(session.debounceTimer)
    session.debounceTimer = setTimeout(() => {
      session.debounceTimer = null
      this.inspectSavedFile(sessionId)
    }, this.debounceMs)
  }

  private inspectSavedFile(sessionId: string) {
    const session = this.sessions.get(sessionId)
    if (!session || !existsSync(session.filePath)) return

    let bytes: Buffer
    try {
      bytes = readFileSync(session.filePath)
    } catch {
      return
    }
    if (bytes.length === 0) return

    const newSha256 = sha256Hex(bytes)
    if (newSha256 === session.lastEmittedSha256) return

    session.lastEmittedSha256 = newSha256
    this.onSaved({
      sessionId: session.sessionId,
      documentId: session.documentId,
      baseVersionId: session.baseVersionId,
      baseSha256: session.baseSha256,
      newSha256,
      filename: session.filename,
      bytesBase64: bytes.toString('base64'),
      savedAt: new Date().toISOString(),
    })
  }

  closeSession(sessionId: string) {
    const session = this.sessions.get(sessionId)
    if (!session) return
    this.sessions.delete(sessionId)
    if (session.debounceTimer) clearTimeout(session.debounceTimer)
    session.watcher.close()
    rmSync(session.sessionDir, { recursive: true, force: true })
  }

  closeAll() {
    for (const sessionId of this.sessions.keys()) {
      this.closeSession(sessionId)
    }
  }

  getSessionFilePathForTesting(sessionId: string): string | null {
    return this.sessions.get(sessionId)?.filePath ?? null
  }
}
