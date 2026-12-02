import { generateContentKey, importContentKey } from './cipher'
import { readDesktopBridge } from '../lib/desktop-bridge'

const DATABASE = 'obiter-personal-store'
const STORE = 'content-keys'
const KEY_ID = 'personal-store-content-key'

function openKeyDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.addEventListener('upgradeneeded', () => {
      request.result.createObjectStore(STORE)
    })
    request.addEventListener('success', () => resolve(request.result))
    request.addEventListener('error', () => {
      reject(
        request.error ?? new Error('Could not open the personal store keys.'),
      )
    })
  })
}

function readKey(database: IDBDatabase): Promise<CryptoKey | null> {
  return new Promise((resolve, reject) => {
    const request = database
      .transaction(STORE, 'readonly')
      .objectStore(STORE)
      .get(KEY_ID)
    request.addEventListener('success', () => {
      const value: unknown = request.result
      if (value === undefined) return resolve(null)
      if (!isCryptoKey(value))
        return reject(new Error('The stored personal store key is not a key.'))
      resolve(value)
    })
    request.addEventListener('error', () => {
      reject(
        request.error ?? new Error('Could not read the personal store key.'),
      )
    })
  })
}

function writeKey(database: IDBDatabase, key: CryptoKey): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, 'readwrite')
    transaction.objectStore(STORE).put(key, KEY_ID)
    transaction.addEventListener('complete', () => resolve())
    transaction.addEventListener('error', () => {
      reject(
        transaction.error ??
          new Error('Could not store the personal store key.'),
      )
    })
  })
}

function isCryptoKey(value: unknown): value is CryptoKey {
  return typeof CryptoKey !== 'undefined' && value instanceof CryptoKey
}

async function browserContentKey() {
  const database = await openKeyDatabase()
  try {
    const existing = await readKey(database)
    if (existing) return existing
    const generated = await generateContentKey()
    await writeKey(database, generated)
    return generated
  } finally {
    database.close()
  }
}

export async function contentKey(): Promise<CryptoKey> {
  const bridge = readDesktopBridge()
  if (!bridge) return browserContentKey()
  const raw = await bridge.getPersonalStoreKey()
  if (!raw) throw new Error('The desktop app did not provide a store key.')
  return importContentKey(raw)
}
