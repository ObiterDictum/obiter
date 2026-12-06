import { afterEach, describe, expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { mkdir, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { evidenceBlock, parseArgs } from './pr-evidence'
import {
  evidenceFileByteLimit,
  uploadEvidence,
  validateArtifactName,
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
  })
  git(seed, ['push', 'origin', 'HEAD:main'])
  return { url: `file://${bare}`, bare }
}

function upload(input: {
  remoteUrl: string
  files: string[]
  privateRemote?: boolean
  prNumber?: number
}) {
  return uploadEvidence({
    remoteUrl: input.remoteUrl,
    privateRemote: input.privateRemote ?? true,
    prNumber: input.prNumber ?? 609,
    files: input.files,
    now: fixedNow,
    random: fixedRandom,
  })
}

describe('pr evidence arguments', () => {
  test('parses an explicit PR number and files', () => {
    expect(parseArgs(['--pr', '609', 'before.png'])).toEqual({
      kind: 'upload',
      prNumber: 609,
      files: ['before.png'],
    })
    expect(parseArgs(['--pr=7', 'a.png', 'b.png'])).toEqual({
      kind: 'upload',
      prNumber: 7,
      files: ['a.png', 'b.png'],
    })
  })

  test('rejects invalid input', () => {
    expect(() => parseArgs([])).toThrow('at least one evidence file')
    expect(() => parseArgs(['--pr', 'zero', 'a.png'])).toThrow('--pr')
    expect(() => parseArgs(['--bogus', 'a.png'])).toThrow('unknown option')
  })
})

describe('evidence artifact names', () => {
  test('accepts ordinary file names', () => {
    expect(validateArtifactName('before-01.png')).toBe('before-01.png')
  })

  test('rejects unsafe names', () => {
    expect(() => validateArtifactName('')).toThrow('unsafe')
    expect(() => validateArtifactName('..')).toThrow('unsafe')
    expect(() => validateArtifactName('a/b.png')).toThrow('unsafe')
    expect(() => validateArtifactName('bad\nname.png')).toThrow('unsafe')
    expect(() => validateArtifactName(' padded.png')).toThrow('unsafe')
  })
})

describe('private evidence upload', () => {
  test('commits evidence under the PR path and prints pinned links', async () => {
    const remote = makeRemote()
    const directory = root()
    const before = path.join(directory, 'before.png')
    const notes = path.join(directory, 'notes.txt')
    await writeFile(before, 'png bytes')
    await writeFile(notes, 'note bytes')
    const result = await upload({
      remoteUrl: remote.url,
      files: [before, notes],
    })
    expect(result.id).toBe(evidenceId)
    expect(result.sha).toMatch(/^[0-9a-f]{40}$/)
    expect(result.files).toEqual([
      {
        name: 'before.png',
        path: `pull-requests/609/${evidenceId}/before.png`,
      },
      {
        name: 'notes.txt',
        path: `pull-requests/609/${evidenceId}/notes.txt`,
      },
    ])
    expect(
      bareGit(remote.bare, [
        'show',
        `main:pull-requests/609/${evidenceId}/before.png`,
      ]),
    ).toBe('png bytes')
    expect(
      bareGit(remote.bare, [
        'show',
        `main:pull-requests/609/${evidenceId}/notes.txt`,
      ]),
    ).toBe('note bytes')
    expect(bareGit(remote.bare, ['log', '-1', '--format=%s', 'main'])).toBe(
      'Evidence for PR #609',
    )
    const block = evidenceBlock(result, webUrl)
    expect(block).toContain('## Before / After')
    expect(block).toContain(
      `![before.png](${webUrl}/blob/${result.sha}/pull-requests/609/${evidenceId}/before.png?raw=true)`,
    )
    expect(block).toContain(
      `[notes.txt](${webUrl}/blob/${result.sha}/pull-requests/609/${evidenceId}/notes.txt)`,
    )
    expect(block).not.toContain('notes.txt?raw=true')
  })

  test('rejects duplicate artifact names before touching the remote', async () => {
    const remote = makeRemote()
    const directory = root()
    const first = path.join(directory, 'one')
    const second = path.join(directory, 'two')
    await mkdir(first)
    await mkdir(second)
    await writeFile(path.join(first, 'same.png'), 'one')
    await writeFile(path.join(second, 'same.png'), 'two')
    await expect(
      upload({
        remoteUrl: remote.url,
        files: [path.join(first, 'same.png'), path.join(second, 'same.png')],
      }),
    ).rejects.toThrow('duplicate evidence artifact name')
    expect(bareGit(remote.bare, ['rev-list', '--count', 'main'])).toBe('1')
  })

  test('rejects a file over the byte limit before touching the remote', async () => {
    const remote = makeRemote()
    const large = path.join(root(), 'large.png')
    await writeFile(large, '')
    await truncate(large, evidenceFileByteLimit + 1)
    await expect(
      upload({ remoteUrl: remote.url, files: [large] }),
    ).rejects.toThrow('per-file byte limit')
    expect(bareGit(remote.bare, ['rev-list', '--count', 'main'])).toBe('1')
  })

  test('refuses a remote that is not private', async () => {
    const remote = makeRemote()
    const file = path.join(root(), 'before.png')
    await writeFile(file, 'png bytes')
    await expect(
      upload({ remoteUrl: remote.url, files: [file], privateRemote: false }),
    ).rejects.toThrow('not a private repository')
    expect(bareGit(remote.bare, ['rev-list', '--count', 'main'])).toBe('1')
  })

  test('rebases and retries after a rejected push', async () => {
    const remote = makeRemote()
    const hook = path.join(remote.bare, 'hooks', 'pre-receive')
    const marker = path.join(remote.bare, 'push-rejected-once')
    await writeFile(
      hook,
      `#!/bin/sh\nif [ ! -f '${marker}' ]; then\n  touch '${marker}'\n  echo 'rejected: test hook' >&2\n  exit 1\nfi\n`,
    )
    execFileSync('chmod', ['+x', hook])
    const file = path.join(root(), 'before.png')
    await writeFile(file, 'png bytes')
    const result = await upload({ remoteUrl: remote.url, files: [file] })
    expect(result.sha).toMatch(/^[0-9a-f]{40}$/)
    expect(
      bareGit(remote.bare, [
        'show',
        `main:pull-requests/609/${evidenceId}/before.png`,
      ]),
    ).toBe('png bytes')
  })
})
