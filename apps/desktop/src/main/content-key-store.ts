import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { randomBytes, randomUUID } from 'node:crypto'
import { dirname } from 'node:path'
import type { EncryptionStorage } from './auth-token-store'

export class DesktopContentKeyStore {
  private operation: Promise<void> = Promise.resolve()

  constructor(
    private readonly keyPath: string,
    private readonly encryptionStorage: EncryptionStorage,
  ) {}

  get(): Promise<string> {
    return this.enqueue(async () => {
      if (!this.encryptionStorage.isEncryptionAvailable())
        throw new Error(
          'OS encryption is unavailable, so the desktop store key is unavailable.',
        )
      const existing = await readFile(this.keyPath).catch(() => null)
      if (existing) return this.encryptionStorage.decryptString(existing)

      const key = randomBytes(32).toString('base64')
      const temporaryPath = `${this.keyPath}.${randomUUID()}.tmp`
      try {
        await mkdir(dirname(this.keyPath), { recursive: true })
        await writeFile(
          temporaryPath,
          this.encryptionStorage.encryptString(key),
          { mode: 0o600 },
        )
        await rename(temporaryPath, this.keyPath)
      } finally {
        await rm(temporaryPath, { force: true }).catch(() => undefined)
      }
      return key
    })
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.operation.then(operation, operation)
    this.operation = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }
}
