import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

export const evidenceFileByteLimit = 32 * 1024 * 1024
const pushAttempts = 3

export type EvidenceUpload = {
  id: string
  sha: string
  files: { name: string; path: string }[]
}

type UploadEvidenceInput = {
  remoteUrl: string
  verifyRemote: () => boolean
  prNumber: number
  files: string[]
  now?: Date
  random?: () => string
}

export function normaliseArtifactName(name: string): string {
  const normalised = name
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[^a-z0-9]+/, '')
  if (!normalised) {
    throw new Error(
      `evidence artifact name has no safe characters: ${JSON.stringify(name)}`,
    )
  }
  return normalised
}

function createEvidenceId(
  now: Date,
  random: () => string = randomUUID,
): string {
  const stamp = now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z')
  return `${stamp}-${random()}`
}

function git(cwd: string, args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
}

function pushRejection(error: unknown): boolean {
  const stderr =
    error instanceof Error && 'stderr' in error ? String(error.stderr) : ''
  return /rejected|non-fast-forward|fetch first/.test(stderr)
}

function pushWithRetry(repoDir: string): void {
  for (let attempt = 0; attempt < pushAttempts; attempt += 1) {
    try {
      git(repoDir, ['push', 'origin', 'HEAD:main'])
      return
    } catch (error) {
      if (!pushRejection(error) || attempt === pushAttempts - 1) throw error
      git(repoDir, ['pull', '--rebase', 'origin', 'main'])
    }
  }
}

function verifyPrivateRemote(verifyRemote: () => boolean): void {
  if (!verifyRemote()) {
    throw new Error(
      'evidence remote is not verified as the private evidence repository; refusing to upload',
    )
  }
}

export async function uploadEvidence(
  input: UploadEvidenceInput,
): Promise<EvidenceUpload> {
  verifyPrivateRemote(input.verifyRemote)
  if (!Number.isSafeInteger(input.prNumber) || input.prNumber < 1) {
    throw new Error('evidence upload requires a valid PR number')
  }
  const candidates: { file: string; name: string; storageName: string }[] = []
  const storageNames = new Set<string>()
  for (const file of input.files) {
    const fileStat = await stat(file)
    if (!fileStat.isFile()) throw new Error(`not a file: ${file}`)
    if (fileStat.size > evidenceFileByteLimit) {
      throw new Error(
        `evidence artifact exceeds the per-file byte limit of ${evidenceFileByteLimit} bytes`,
      )
    }
    const name = path.basename(file)
    const storageName = normaliseArtifactName(name)
    if (storageNames.has(storageName)) {
      throw new Error(`duplicate evidence artifact name: ${storageName}`)
    }
    storageNames.add(storageName)
    candidates.push({ file, name, storageName })
  }
  const id = createEvidenceId(input.now ?? new Date(), input.random)
  const evidenceDir = `pull-requests/${input.prNumber}/${id}`
  const scratch = await mkdtemp(path.join(tmpdir(), 'obiter-pr-evidence-'))
  try {
    const repoDir = path.join(scratch, 'repo')
    git(scratch, [
      'clone',
      '--depth',
      '1',
      '--filter=blob:none',
      '--sparse',
      input.remoteUrl,
      repoDir,
    ])
    const targetDir = path.join(repoDir, evidenceDir)
    await mkdir(targetDir, { recursive: true })
    const files: { name: string; path: string }[] = []
    for (const candidate of candidates) {
      await copyFile(
        candidate.file,
        path.join(targetDir, candidate.storageName),
      )
      files.push({
        name: candidate.name,
        path: `${evidenceDir}/${candidate.storageName}`,
      })
    }
    git(repoDir, ['add', '--sparse', evidenceDir])
    git(repoDir, ['commit', '-m', `Evidence for PR #${input.prNumber}`])
    verifyPrivateRemote(input.verifyRemote)
    pushWithRetry(repoDir)
    return { id, sha: git(repoDir, ['rev-parse', 'HEAD']), files }
  } finally {
    await rm(scratch, { recursive: true, force: true }).catch((error) => {
      console.error(
        `warning: failed to remove the temporary evidence clone at ${scratch}: ${error instanceof Error ? error.message : String(error)}`,
      )
    })
  }
}
