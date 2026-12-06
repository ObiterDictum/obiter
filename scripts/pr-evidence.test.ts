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
    expect(() => parseArgs(['--pr', '0609', 'a.png'])).toThrow('--pr')
    expect(() => parseArgs(['--pr', '6.5', 'a.png'])).toThrow('--pr')
    expect(() => parseArgs(['--bogus', 'a.png'])).toThrow('unknown option')
  })
})

describe('evidence artifact names', () => {
  test('normalises a macOS-style screenshot name', () => {
    expect(
      normaliseArtifactName('Screen Shot 2026-01-02 at 3.04.05 PM.png'),
    ).toBe('screen-shot-2026-01-02-at-3.04.05-pm.png')
  })

  test('normalises characters that break links', () => {
    expect(normaliseArtifactName('a#b.png')).toBe('a-b.png')
    expect(normaliseArtifactName('a?b%c(d).png')).toBe('a-b-c-d-.png')
    expect(normaliseArtifactName('  padded  spaced .png ')).toBe(
      'padded-spaced-.png-',
    )
  })

  test('rejects a name with no safe characters', () => {
    expect(() => normaliseArtifactName('###')).toThrow('no safe characters')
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

  test('stores normalised names and labels links with the original names', async () => {
    const remote = makeRemote()
    const directory = root()
    const shot = path.join(
      directory,
      'Screen Shot 2026-01-02 at 3.04.05 PM.png',
    )
    const hash = path.join(directory, 'a#b.png')
    await writeFile(shot, 'shot bytes')
    await writeFile(hash, 'hash bytes')
    const result = await upload({
      remoteUrl: remote.url,
      files: [shot, hash],
    })
    expect(result.files).toEqual([
      {
        name: 'Screen Shot 2026-01-02 at 3.04.05 PM.png',
        path: `pull-requests/609/${evidenceId}/screen-shot-2026-01-02-at-3.04.05-pm.png`,
      },
      {
        name: 'a#b.png',
        path: `pull-requests/609/${evidenceId}/a-b.png`,
      },
    ])
    expect(
      bareGit(remote.bare, [
        'show',
        `main:pull-requests/609/${evidenceId}/screen-shot-2026-01-02-at-3.04.05-pm.png`,
      ]),
    ).toBe('shot bytes')
    expect(
      bareGit(remote.bare, [
        'show',
        `main:pull-requests/609/${evidenceId}/a-b.png`,
      ]),
    ).toBe('hash bytes')
    const block = evidenceBlock(result, webUrl)
    expect(block).toContain(
      `![Screen Shot 2026-01-02 at 3.04.05 PM.png](${webUrl}/blob/${result.sha}/pull-requests/609/${evidenceId}/screen-shot-2026-01-02-at-3.04.05-pm.png?raw=true)`,
    )
    expect(block).toContain(
      `![a#b.png](${webUrl}/blob/${result.sha}/pull-requests/609/${evidenceId}/a-b.png?raw=true)`,
    )
  })

  test('escapes Markdown brackets in link labels', () => {
    const block = evidenceBlock(
      {
        id: evidenceId,
        sha: 'a'.repeat(40),
        files: [
          {
            name: 'before [final].png',
            path: `pull-requests/609/${evidenceId}/before-final-.png`,
          },
        ],
      },
      webUrl,
    )
    expect(block).toContain('![before \\[final\\].png](')
  })

  test('rejects duplicates after normalisation before touching the remote', async () => {
    const remote = makeRemote()
    const directory = root()
    await writeFile(path.join(directory, 'a#b.png'), 'one')
    await writeFile(path.join(directory, 'a?b.png'), 'two')
    await expect(
      upload({
        remoteUrl: remote.url,
        files: [
          path.join(directory, 'a#b.png'),
          path.join(directory, 'a?b.png'),
        ],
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

  test('rebases and retries after a competing commit rejects the push', async () => {
    const remote = makeRemote()
    const hook = path.join(remote.bare, 'hooks', 'pre-receive')
    const marker = path.join(remote.bare, 'competing-created')
    await writeFile(
      hook,
      `#!/bin/sh
if [ ! -f '${marker}' ]; then
  touch '${marker}'
  (
    unset GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_QUARANTINE_PATH
    blob=$(echo competing | git hash-object -w --stdin) || exit 1
    tree=$(printf '100644 blob %s\\tcompeting.txt\\n' "$blob" | git mktree) || exit 1
    commit=$(git commit-tree "$tree" -p main -m 'competing') || exit 1
    git update-ref refs/heads/main "$commit" || exit 1
  )
  echo 'rejected: first push declined by test hook' >&2
  exit 1
fi
`,
    )
    execFileSync('chmod', ['+x', hook])
    const file = path.join(root(), 'before.png')
    await writeFile(file, 'png bytes')
    const result = await upload({ remoteUrl: remote.url, files: [file] })
    expect(result.sha).toBe(bareGit(remote.bare, ['rev-parse', 'main']))
    expect(bareGit(remote.bare, ['show', 'main:competing.txt'])).toBe(
      'competing',
    )
    expect(
      bareGit(remote.bare, [
        'show',
        `main:pull-requests/609/${evidenceId}/before.png`,
      ]),
    ).toBe('png bytes')
  })
})
