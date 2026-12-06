import { S3Client } from 'bun'
import { createHash, randomUUID } from 'node:crypto'
import {
  link,
  mkdir,
  mkdtemp,
  rm,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { isIP } from 'node:net'
import path from 'node:path'
import {
  getObject,
  putObject,
  readStreamLimited,
} from './pr-evidence-object-store'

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

export const evidenceLimits = {
  manifestBytes: 64 * 1024,
  fileCount: 20,
  fileBytes: 32 * 1024 * 1024,
  totalBytes: 128 * 1024 * 1024,
} as const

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
    `${validateNamespace(namespace)}/${revision}-${stamp}-${random()}`,
  )
}

function isLoopbackHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (host === 'localhost' || host.endsWith('.localhost')) return true
  if (isIP(host) === 4) return host.startsWith('127.')
  return host === '::1'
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
  if (url.protocol === 'http:' && !isLoopbackHost(url.hostname)) {
    throw new Error(
      'OBITER_PR_EVIDENCE_ENDPOINT must use HTTPS outside loopback test endpoints',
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

function fileCountError(): Error {
  return new Error(
    `too many evidence files: file count limit is ${evidenceLimits.fileCount}`,
  )
}

function perFileBytesError(): Error {
  return new Error(
    `evidence artifact exceeds the per-file byte limit of ${evidenceLimits.fileBytes} bytes`,
  )
}

function totalBytesError(operation: 'upload' | 'download'): Error {
  return new Error(
    `evidence ${operation} exceeds the total byte limit of ${evidenceLimits.totalBytes} bytes`,
  )
}

function validateFileLimits(
  files: { size: number }[],
  operation: 'upload' | 'download',
): void {
  if (files.length > evidenceLimits.fileCount) throw fileCountError()
  let total = 0
  for (const file of files) {
    if (file.size > evidenceLimits.fileBytes) throw perFileBytesError()
    total += file.size
    if (total > evidenceLimits.totalBytes) throw totalBytesError(operation)
  }
}

export async function uploadEvidence(
  input: UploadEvidenceInput,
): Promise<{ id: string; files: EvidenceFile[] }> {
  const namespace = validateNamespace(input.namespace)
  const now = input.now ?? new Date()
  const id = createEvidenceId(namespace, input.revision, now, input.random)
  if (input.files.length > evidenceLimits.fileCount) throw fileCountError()
  const candidates: { file: string; name: string; size: number }[] = []
  const names = new Set<string>()
  for (const file of input.files) {
    const fileStat = await stat(file)
    if (!fileStat.isFile()) throw new Error(`not a file: ${file}`)
    const name = validateArtifactName(path.basename(file))
    if (names.has(name))
      throw new Error(`duplicate evidence artifact name: ${name}`)
    names.add(name)
    candidates.push({ file, name, size: fileStat.size })
  }
  validateFileLimits(candidates, 'upload')
  const uploaded: EvidenceFile[] = []
  let totalRead = 0
  for (const candidate of candidates) {
    const remaining = evidenceLimits.totalBytes - totalRead
    const byteLimit = Math.min(evidenceLimits.fileBytes, remaining)
    const bytes = await readStreamLimited({
      stream: Bun.file(candidate.file).stream(),
      limit: byteLimit,
      limitError:
        byteLimit === evidenceLimits.fileBytes
          ? perFileBytesError
          : () => totalBytesError('upload'),
      readFailure: `failed to read evidence artifact: ${candidate.name}`,
    })
    totalRead += bytes.byteLength
    if (totalRead > evidenceLimits.totalBytes) throw totalBytesError('upload')
    const sha256 = sha256Bytes(bytes)
    await putObject(
      input.client,
      evidenceObjectKey(input.config.prefix, id, candidate.name),
      bytes,
      'upload artifact',
    )
    uploaded.push({ name: candidate.name, sha256, size: bytes.byteLength })
  }
  const manifest: EvidenceManifest = {
    version: 1,
    id,
    revision: input.revision,
    worktreeDirty: input.worktreeDirty,
    createdAt: now.toISOString(),
    files: uploaded,
  }
  const manifestBytes = new TextEncoder().encode(
    `${JSON.stringify(manifest, null, 2)}\n`,
  )
  if (manifestBytes.byteLength > evidenceLimits.manifestBytes) {
    throw new Error(
      `evidence manifest exceeds the manifest byte limit of ${evidenceLimits.manifestBytes} bytes`,
    )
  }
  await putObject(
    input.client,
    evidenceManifestKey(input.config.prefix, id),
    manifestBytes,
    'upload manifest',
  )
  return { id, files: uploaded }
}

function parseManifest(text: string): EvidenceManifest {
  const parsed: unknown = JSON.parse(text)
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('evidence manifest is not an object')
  }
  // SAFETY: only property reads; each value is validated before entering EvidenceManifest.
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
  const names = new Set<string>()
  const files = record.files.map((file) => {
    if (typeof file !== 'object' || file === null || Array.isArray(file)) {
      throw new Error('evidence manifest file entry is not an object')
    }
    // SAFETY: only property reads; each value is validated before entering EvidenceFile.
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
    const name = validateArtifactName(entry.name)
    if (names.has(name)) {
      throw new Error('evidence manifest has duplicate artifact names')
    }
    names.add(name)
    return {
      name,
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

function validateManifestLimits(manifest: EvidenceManifest): void {
  validateFileLimits(manifest.files, 'download')
}

export async function downloadEvidence(
  input: DownloadEvidenceInput,
): Promise<string[]> {
  const id = validateEvidenceId(input.id)
  const manifestKey = evidenceManifestKey(input.config.prefix, id)
  const manifestBytes = await getObject({
    client: input.client,
    key: manifestKey,
    limit: evidenceLimits.manifestBytes,
    limitError: () =>
      new Error(
        `evidence manifest exceeds the manifest byte limit of ${evidenceLimits.manifestBytes} bytes`,
      ),
    operation: 'download manifest',
  })
  const manifest = parseManifest(new TextDecoder().decode(manifestBytes))
  if (manifest.id !== id)
    throw new Error('evidence manifest id does not match its key')
  validateManifestLimits(manifest)
  await mkdir(input.outputDir, { recursive: true })
  const stagingDir = await mkdtemp(path.join(input.outputDir, '.evidence-'))
  const installed: string[] = []
  try {
    const staged: { name: string; stagingPath: string }[] = []
    let totalRead = 0
    for (const file of manifest.files) {
      const key = evidenceObjectKey(input.config.prefix, id, file.name)
      const remaining = evidenceLimits.totalBytes - totalRead
      const byteLimit = Math.min(evidenceLimits.fileBytes, remaining)
      const bytes = await getObject({
        client: input.client,
        key,
        limit: byteLimit,
        limitError:
          byteLimit === evidenceLimits.fileBytes
            ? perFileBytesError
            : () => totalBytesError('download'),
        operation: 'download artifact',
      })
      totalRead += bytes.byteLength
      if (totalRead > evidenceLimits.totalBytes)
        throw totalBytesError('download')
      if (
        bytes.byteLength !== file.size ||
        sha256Bytes(bytes) !== file.sha256
      ) {
        throw new Error(
          `evidence artifact failed integrity verification: ${file.name}`,
        )
      }
      const stagingPath = path.join(stagingDir, file.name)
      await writeFile(stagingPath, bytes, { flag: 'wx' })
      staged.push({ name: file.name, stagingPath })
    }
    for (const entry of staged) {
      const target = path.join(input.outputDir, entry.name)
      try {
        await link(entry.stagingPath, target)
      } catch (error) {
        if (
          error instanceof Error &&
          'code' in error &&
          error.code === 'EEXIST'
        ) {
          throw new Error(
            `evidence download target already exists: ${entry.name}`,
          )
        }
        throw error
      }
      installed.push(target)
    }
    return installed
  } catch (error) {
    for (const target of installed) {
      await unlink(target).catch(() => undefined)
    }
    throw error
  } finally {
    await rm(stagingDir, { recursive: true, force: true }).catch(
      () => undefined,
    )
  }
}
