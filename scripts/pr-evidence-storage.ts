import { S3Client } from 'bun'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

type EvidenceConfigKey =
  | 'OBITER_PR_EVIDENCE_ENDPOINT'
  | 'OBITER_PR_EVIDENCE_REGION'
  | 'OBITER_PR_EVIDENCE_BUCKET'
  | 'OBITER_PR_EVIDENCE_ACCESS_KEY_ID'
  | 'OBITER_PR_EVIDENCE_SECRET_ACCESS_KEY'

export type EvidenceConfig = {
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
  sessionToken?: string
  prefix: string
  addressing: 'path' | 'virtual'
}

export type EvidenceFile = {
  name: string
  sha256: string
  size: number
}

type EvidenceManifest = {
  version: 1
  id: string
  revision: string
  worktreeDirty: boolean
  createdAt: string
  files: EvidenceFile[]
}

export type UploadEvidenceInput = {
  client: S3Client
  config: EvidenceConfig
  namespace: string
  files: string[]
  revision: string
  worktreeDirty: boolean
  now?: Date
  random?: () => string
}

export type DownloadEvidenceInput = {
  client: S3Client
  config: EvidenceConfig
  id: string
  outputDir: string
}

const configKeys: EvidenceConfigKey[] = [
  'OBITER_PR_EVIDENCE_ENDPOINT',
  'OBITER_PR_EVIDENCE_REGION',
  'OBITER_PR_EVIDENCE_BUCKET',
  'OBITER_PR_EVIDENCE_ACCESS_KEY_ID',
  'OBITER_PR_EVIDENCE_SECRET_ACCESS_KEY',
]

const safeSegment = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/
const sha256Pattern = /^[0-9a-f]{64}$/
const defaultPrefix = 'pull-requests'

function requiredEnv(env: NodeJS.ProcessEnv, key: EvidenceConfigKey): string {
  const value = env[key]?.trim()
  if (!value) {
    throw new Error(
      `missing private evidence storage configuration: ${key}; refusing to use a public fallback`,
    )
  }
  return value
}

function evidenceAddressing(value: string | undefined): 'path' | 'virtual' {
  const addressing = value?.trim() || 'path'
  if (addressing === 'path' || addressing === 'virtual') return addressing
  throw new Error('OBITER_PR_EVIDENCE_ADDRESSING must be path or virtual')
}

export function loadEvidenceConfig(env: NodeJS.ProcessEnv): EvidenceConfig {
  const values = Object.fromEntries(
    configKeys.map((key) => [key, requiredEnv(env, key)]),
  )
  return {
    endpoint: values.OBITER_PR_EVIDENCE_ENDPOINT,
    region: values.OBITER_PR_EVIDENCE_REGION,
    bucket: values.OBITER_PR_EVIDENCE_BUCKET,
    accessKeyId: values.OBITER_PR_EVIDENCE_ACCESS_KEY_ID,
    secretAccessKey: values.OBITER_PR_EVIDENCE_SECRET_ACCESS_KEY,
    sessionToken: env.OBITER_PR_EVIDENCE_SESSION_TOKEN?.trim() || undefined,
    prefix: normalisePrefix(env.OBITER_PR_EVIDENCE_PREFIX ?? defaultPrefix),
    addressing: evidenceAddressing(env.OBITER_PR_EVIDENCE_ADDRESSING),
  }
}

export function normalisePrefix(value: string): string {
  const prefix = value.trim().replace(/^\/+|\/+$/g, '')
  if (!prefix || prefix.split('/').some((part) => !safeSegment.test(part))) {
    throw new Error(
      'OBITER_PR_EVIDENCE_PREFIX must be one or more safe key segments',
    )
  }
  return prefix
}

export function validateNamespace(value: string): string {
  if (!safeSegment.test(value)) {
    throw new Error('evidence namespace must be a safe key segment')
  }
  return value
}

export function validateEvidenceId(value: string): string {
  const parts = value.split('/')
  if (parts.length !== 2 || parts.some((part) => !safeSegment.test(part))) {
    throw new Error('evidence id must have the form <namespace>/<run-id>')
  }
  return value
}

export function validateArtifactName(name: string): string {
  if (
    !name ||
    name === '.' ||
    name === '..' ||
    name !== name.trim() ||
    name.includes('/') ||
    name.includes('\\') ||
    [...name].some((char) => {
      const code = char.charCodeAt(0)
      return code < 32 || code === 127
    })
  ) {
    throw new Error(`unsafe evidence artifact name: ${JSON.stringify(name)}`)
  }
  return name
}

export function evidenceObjectKey(
  prefix: string,
  id: string,
  name: string,
): string {
  return `${normalisePrefix(prefix)}/${validateEvidenceId(id)}/${validateArtifactName(name)}`
}

export function evidenceManifestKey(prefix: string, id: string): string {
  return `${normalisePrefix(prefix)}/${validateEvidenceId(id)}.manifest.json`
}

export function createEvidenceId(
  namespace: string,
  revision: string,
  now: Date,
  random: () => string = randomUUID,
): string {
  const stamp = now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z')
  return validateEvidenceId(
    `${validateNamespace(namespace)}/${revision}-${stamp}-${random().slice(0, 8)}`,
  )
}

export function evidenceClientEndpoint(config: EvidenceConfig): string {
  let url: URL
  try {
    url = new URL(config.endpoint)
  } catch {
    throw new Error('OBITER_PR_EVIDENCE_ENDPOINT must be a valid URL')
  }
  if (
    (url.protocol !== 'https:' && url.protocol !== 'http:') ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'OBITER_PR_EVIDENCE_ENDPOINT must be a plain HTTP or HTTPS service URL',
    )
  }
  if (config.addressing === 'path') return config.endpoint
  url.hostname = `${config.bucket}.${url.hostname}`
  const endpoint = url.toString()
  return url.pathname === '/' && endpoint.endsWith('/')
    ? endpoint.slice(0, -1)
    : endpoint
}

export function createEvidenceClient(config: EvidenceConfig): S3Client {
  return new S3Client({
    endpoint: evidenceClientEndpoint(config),
    region: config.region,
    bucket: config.bucket,
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    sessionToken: config.sessionToken,
    virtualHostedStyle: config.addressing === 'virtual',
  })
}

function sha256Bytes(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

export async function uploadEvidence(
  input: UploadEvidenceInput,
): Promise<{ id: string; files: EvidenceFile[] }> {
  const namespace = validateNamespace(input.namespace)
  const now = input.now ?? new Date()
  const id = createEvidenceId(namespace, input.revision, now, input.random)
  const uploaded: EvidenceFile[] = []
  const names = new Set<string>()
  for (const file of input.files) {
    const fileStat = await stat(file)
    if (!fileStat.isFile()) throw new Error(`not a file: ${file}`)
    const name = validateArtifactName(path.basename(file))
    if (names.has(name))
      throw new Error(`duplicate evidence artifact name: ${name}`)
    names.add(name)
    const bytes = new Uint8Array(await Bun.file(file).arrayBuffer())
    const sha256 = sha256Bytes(bytes)
    await input.client.write(
      evidenceObjectKey(input.config.prefix, id, name),
      bytes,
    )
    uploaded.push({ name, sha256, size: bytes.byteLength })
  }
  const manifest: EvidenceManifest = {
    version: 1,
    id,
    revision: input.revision,
    worktreeDirty: input.worktreeDirty,
    createdAt: now.toISOString(),
    files: uploaded,
  }
  await input.client.write(
    evidenceManifestKey(input.config.prefix, id),
    `${JSON.stringify(manifest, null, 2)}\n`,
    { type: 'application/json' },
  )
  return { id, files: uploaded }
}

function parseManifest(text: string): EvidenceManifest {
  const parsed: unknown = JSON.parse(text)
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('evidence manifest is not an object')
  }
  // SAFETY: the object check above only permits property reads; every value used
  // below is validated before it enters EvidenceManifest.
  const record = parsed as Record<string, unknown>
  if (
    record.version !== 1 ||
    typeof record.id !== 'string' ||
    typeof record.revision !== 'string' ||
    typeof record.worktreeDirty !== 'boolean' ||
    typeof record.createdAt !== 'string' ||
    !Array.isArray(record.files)
  ) {
    throw new Error('evidence manifest has an invalid shape')
  }
  const files = record.files.map((file) => {
    if (typeof file !== 'object' || file === null || Array.isArray(file)) {
      throw new Error('evidence manifest file entry is not an object')
    }
    // SAFETY: the object check above only permits property reads; every value is
    // validated before it enters the returned EvidenceFile.
    const entry = file as Record<string, unknown>
    if (
      typeof entry.name !== 'string' ||
      typeof entry.sha256 !== 'string' ||
      !sha256Pattern.test(entry.sha256) ||
      typeof entry.size !== 'number' ||
      !Number.isSafeInteger(entry.size) ||
      entry.size < 0
    ) {
      throw new Error('evidence manifest file entry has an invalid shape')
    }
    return {
      name: validateArtifactName(entry.name),
      sha256: entry.sha256,
      size: entry.size,
    }
  })
  return {
    version: 1,
    id: validateEvidenceId(record.id),
    revision: record.revision,
    worktreeDirty: record.worktreeDirty,
    createdAt: record.createdAt,
    files,
  }
}

export async function downloadEvidence(
  input: DownloadEvidenceInput,
): Promise<string[]> {
  const id = validateEvidenceId(input.id)
  const manifestKey = evidenceManifestKey(input.config.prefix, id)
  const manifest = parseManifest(await input.client.file(manifestKey).text())
  if (manifest.id !== id)
    throw new Error('evidence manifest id does not match its key')
  await mkdir(input.outputDir, { recursive: true })
  const written: string[] = []
  for (const file of manifest.files) {
    const key = evidenceObjectKey(input.config.prefix, id, file.name)
    const bytes = new Uint8Array(await input.client.file(key).arrayBuffer())
    if (bytes.byteLength !== file.size || sha256Bytes(bytes) !== file.sha256) {
      throw new Error(
        `evidence artifact failed integrity verification: ${file.name}`,
      )
    }
    const target = path.join(input.outputDir, file.name)
    await writeFile(target, bytes)
    written.push(target)
  }
  return written
}
