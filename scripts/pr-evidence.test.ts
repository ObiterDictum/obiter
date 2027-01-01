import { afterEach, describe, expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { evidenceBlock, parseArgs } from './pr-evidence'
import {
  evidenceFileByteLimit,
  normaliseArtifactName,
  uploadEvidence,
} from './pr-evidence-storage'

process.env.GIT_AUTHOR_NAME = 'Evidence Test'
process.env.GIT_AUTHOR_EMAIL = 'evidence-test@example.test'
process.env.GIT_COMMITTER_NAME = 'Evidence Test'
process.env.GIT_COMMITTER_EMAIL = 'evidence-test@example.test'

const roots: string[] = []
const fixedNow = new Date('2026-01-02T03:04:05.000Z')
const fixedRandom = () => '12345678-0000-4000-8000-000000000000'
const evidenceId = '20260102T030405Z-12345678-0000-4000-8000-000000000000'
const webUrl = 'https://github.com/ObiterDictum/pr-evidence'

function root(): string {
  const directory = mkdtempSync(path.join(tmpdir(), 'obiter-pr-evidence-test-'))
  roots.push(directory)
  return directory
}

afterEach(() => {
  while (roots.length > 0) {
    const directory = roots.pop()
    if (directory) rmSync(directory, { recursive: true, force: true })
  }
})

function git(cwd: string, args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
}

function bareGit(bare: string, args: string[]): string {
  return execFileSync('git', ['--git-dir', bare, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
}

function makeRemote(): { url: string; bare: string } {
  const directory = root()
  const bare = path.join(directory, 'remote.git')
  git(directory, ['init', '--bare', '-b', 'main', bare])
  const seed = path.join(directory, 'seed')
  git(directory, ['clone', bare, seed])
  execFileSync('git', ['commit', '--allow-empty', '-m', 'seed'], {
    cwd: seed,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  git(seed, ['push', 'origin', 'HEAD:main'])
  return { url: `file://${bare}`, bare }
}

function upload(input: {
  remoteUrl: string
  files: string[]
  verifyRemote?: () => boolean
  prNumber?: number
}) {
  return uploadEvidence({
    remoteUrl: input.remoteUrl,
    verifyRemote: input.verifyRemote ?? (() => true),
    prNumber: input.prNumber ?? 609,
    files: input.files,
    now: fixedNow,
    random: fixedRandom,
  })
}

describe('private evidence upload', () => {
  test('refuses a remote that is not verified as private', async () => {
    const remote = makeRemote()
    const file = path.join(root(), 'before.png')
    await writeFile(file, 'png bytes')
    await expect(
      upload({
        remoteUrl: remote.url,
        files: [file],
        verifyRemote: () => false,
      }),
    ).rejects.toThrow('not verified as the private evidence repository')
    expect(bareGit(remote.bare, ['rev-list', '--count', 'main'])).toBe('1')
  })

  test('verifies the remote again right before pushing', async () => {
    const remote = makeRemote()
    const file = path.join(root(), 'before.png')
    await writeFile(file, 'png bytes')
    let calls = 0
    const result = await upload({
      remoteUrl: remote.url,
      files: [file],
      verifyRemote: () => {
        calls += 1
        return true
      },
    })
    expect(result.sha).toMatch(/^[0-9a-f]{40}$/)
    expect(calls).toBe(2)
  })
})
