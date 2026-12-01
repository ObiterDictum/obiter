import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'bun:test'
import type { EncryptionStorage } from './auth-token-store'
import { DesktopContentKeyStore } from './content-key-store'

const directories: string[] = []

async function keyPath() {
  const directory = await mkdtemp(join(tmpdir(), 'obiter-store-key-'))
  directories.push(directory)
  return join(directory, 'personal-store-key')
}

function wrappingStorage(): EncryptionStorage {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (value) =>
      Buffer.from(`wrapped:${Buffer.from(value).toString('base64')}`),
    decryptString: (value) =>
      Buffer.from(
        value.toString().replace('wrapped:', ''),
        'base64',
      ).toString(),
  }
}

afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((directory) =>
        rm(directory, { recursive: true, force: true }).catch(() => undefined),
      ),
  )
})

describe('DesktopContentKeyStore', () => {
  it('keeps one key across restarts so stored rows still decrypt', async () => {
    const path = await keyPath()
    const encryptionStorage = wrappingStorage()
    const first = await new DesktopContentKeyStore(
      path,
      encryptionStorage,
    ).get()
    const second = await new DesktopContentKeyStore(
      path,
      encryptionStorage,
    ).get()

    expect(first).toHaveLength(44)
    expect(second).toBe(first)
  })

  it('wraps the key on disk instead of writing it in the clear', async () => {
    const path = await keyPath()
    const encryptionStorage = wrappingStorage()
    const key = await new DesktopContentKeyStore(path, encryptionStorage).get()

    const stored = await readFile(path)
    expect(stored.toString()).not.toContain(key)
    expect(encryptionStorage.decryptString(stored)).toBe(key)
  })

  it('refuses to hand out a key when OS encryption is unavailable', async () => {
    const path = await keyPath()
    const store = new DesktopContentKeyStore(path, {
      ...wrappingStorage(),
      isEncryptionAvailable: () => false,
    })

    expect(store.get()).rejects.toThrow(
      'OS encryption is unavailable, so the desktop store key is unavailable.',
    )
  })
})
