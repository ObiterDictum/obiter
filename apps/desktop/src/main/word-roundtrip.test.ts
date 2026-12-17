import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'bun:test'
import {
  DesktopWordRoundtripManager,
  isWordTempFilename,
  sanitiseWordFilename,
  type WordRoundtripSaveEvent,
} from './word-roundtrip'

function sha256(content: string): string {
  return createHash('sha256').update(Buffer.from(content)).digest('hex')
}

async function waitFor(predicate: () => boolean, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error('Timed out waiting for condition.')
}

describe('sanitiseWordFilename & isWordTempFilename', () => {
  it('strips path traversal segments and ensures .docx suffix', () => {
    expect(sanitiseWordFilename('../../etc/passwd')).toBe('passwd.docx')
    expect(sanitiseWordFilename('..\\secrets\\Witness Statement.docx')).toBe(
      'Witness Statement.docx',
    )
    expect(sanitiseWordFilename('...')).toBe('document.docx')
  })

  it('recognises Microsoft Word lock and temporary files', () => {
    expect(isWordTempFilename('~$Agreement.docx')).toBe(true)
    expect(isWordTempFilename('.~lock.Agreement.docx#')).toBe(true)
    expect(isWordTempFilename('WRD0001.tmp')).toBe(true)
    expect(isWordTempFilename('Agreement.docx')).toBe(false)
  })
})

describe('DesktopWordRoundtripManager', () => {
  const tempRoots: string[] = []

  afterEach(() => {
    while (tempRoots.length > 0) {
      const root = tempRoots.pop()
      if (root) rmSync(root, { recursive: true, force: true })
    }
  })

  it('opens a .docx copy, detects saved edits with SHA-256, ignores lock files, and cleans up on close', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'obiter-word-test-'))
    tempRoots.push(rootDir)
    const openedPaths: string[] = []
    const savedEvents: WordRoundtripSaveEvent[] = []

    const manager = new DesktopWordRoundtripManager({
      rootDir,
      debounceMs: 50,
      openPath: async (filePath) => {
        openedPaths.push(filePath)
        return ''
      },
      onSaved: (event) => savedEvents.push(event),
    })

    const initialContent = 'initial-docx-bytes'
    const session = await manager.openDocument({
      documentId: 'doc_1',
      versionId: 'ver_1',
      filename: 'Advice Note.docx',
      baseSha256: sha256(initialContent),
      bytesBase64: Buffer.from(initialContent).toString('base64'),
    })

    expect(openedPaths).toHaveLength(1)
    const filePath = manager.getSessionFilePathForTesting(session.sessionId)
    expect(filePath).not.toBeNull()
    expect(existsSync(filePath ?? '')).toBe(true)

    const sessionDir = join(rootDir, session.sessionId)
    writeFileSync(join(sessionDir, '~$Advice Note.docx'), 'lock')
    await new Promise((resolve) => setTimeout(resolve, 120))
    expect(savedEvents).toHaveLength(0)

    const updatedContent = 'updated-docx-bytes-v2'
    writeFileSync(filePath ?? '', updatedContent)
    await waitFor(() => savedEvents.length === 1)

    expect(savedEvents[0]?.documentId).toBe('doc_1')
    expect(savedEvents[0]?.baseVersionId).toBe('ver_1')
    expect(savedEvents[0]?.baseSha256).toBe(sha256(initialContent))
    expect(savedEvents[0]?.newSha256).toBe(sha256(updatedContent))
    expect(
      Buffer.from(savedEvents[0]?.bytesBase64 ?? '', 'base64').toString(),
    ).toBe(updatedContent)

    manager.closeSession(session.sessionId)
    expect(existsSync(sessionDir)).toBe(false)
  })

  it('rejects opening when downloaded bytes fail SHA-256 verification', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'obiter-word-test-'))
    tempRoots.push(rootDir)

    const manager = new DesktopWordRoundtripManager({
      rootDir,
      openPath: async () => '',
      onSaved: () => {},
    })

    await expect(
      manager.openDocument({
        documentId: 'doc_1',
        versionId: 'ver_1',
        filename: 'Brief.docx',
        baseSha256: '0'.repeat(64),
        bytesBase64: Buffer.from('real-bytes').toString('base64'),
      }),
    ).rejects.toThrow(/checksum/i)
  })
})
