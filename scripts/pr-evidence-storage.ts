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
  privateRemote: boolean
  prNumber: number
  files: string[]
  now?: Date
  random?: () => string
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

export async function uploadEvidence(
  input: UploadEvidenceInput,
): Promise<EvidenceUpload> {
  if (!input.privateRemote) {
    throw new Error(
      'evidence remote is not a private repository; refusing to upload',
    )
  }
  if (!Number.isSafeInteger(input.prNumber) || input.prNumber < 1) {
    throw new Error('evidence upload requires a valid PR number')
  }
  const candidates: { file: string; name: string }[] = []
  const names = new Set<string>()
  for (const file of input.files) {
    const fileStat = await stat(file)
    if (!fileStat.isFile()) throw new Error(`not a file: ${file}`)
    if (fileStat.size > evidenceFileByteLimit) {
      throw new Error(
        `evidence artifact exceeds the per-file byte limit of ${evidenceFileByteLimit} bytes`,
      )
    }
    const name = validateArtifactName(path.basename(file))
    if (names.has(name)) {
      throw new Error(`duplicate evidence artifact name: ${name}`)
    }
    names.add(name)
    candidates.push({ file, name })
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
      await copyFile(candidate.file, path.join(targetDir, candidate.name))
      files.push({
        name: candidate.name,
        path: `${evidenceDir}/${candidate.name}`,
      })
    }
    git(repoDir, ['add', '--sparse', evidenceDir])
    git(repoDir, ['commit', '-m', `Evidence for PR #${input.prNumber}`])
    pushWithRetry(repoDir)
    return { id, sha: git(repoDir, ['rev-parse', 'HEAD']), files }
  } finally {
    await rm(scratch, { recursive: true, force: true }).catch(() => undefined)
  }
}
