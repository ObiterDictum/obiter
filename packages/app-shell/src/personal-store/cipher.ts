const PREFIX = 'v1'
const NONCE_BYTES = 12
const ALGORITHM = { name: 'AES-GCM' } as const
const KEY_ALGORITHM = { name: 'AES-GCM', length: 256 } as const

export interface ContentCipher {
  seal(plain: string): Promise<string>
  open(sealed: string): Promise<string>
}

export function bytesToBase64(bytes: Uint8Array) {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk)
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  return btoa(binary)
}

export function bytesFromBase64(value: string) {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1)
    bytes[index] = binary.charCodeAt(index)
  return bytes
}

export async function contentCipher(key: CryptoKey): Promise<ContentCipher> {
  const encoder = new TextEncoder()
  const decoder = new TextDecoder()
  return {
    async seal(plain) {
      const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES))
      const sealed = await crypto.subtle.encrypt(
        { ...ALGORITHM, iv: nonce },
        key,
        encoder.encode(plain),
      )
      return `${PREFIX}.${bytesToBase64(nonce)}.${bytesToBase64(new Uint8Array(sealed))}`
    },
    async open(sealed) {
      const [prefix, nonce, payload] = sealed.split('.')
      if (prefix !== PREFIX || !nonce || !payload)
        throw new Error(
          'This value is not sealed in the personal store format.',
        )
      const plain = await crypto.subtle.decrypt(
        { ...ALGORITHM, iv: bytesFromBase64(nonce) },
        key,
        bytesFromBase64(payload),
      )
      return decoder.decode(plain)
    },
  }
}

export async function generateContentKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(KEY_ALGORITHM, false, ['encrypt', 'decrypt'])
}

export async function importContentKey(raw: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    bytesFromBase64(raw),
    ALGORITHM,
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function textHash(text: string) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text),
  )
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}
