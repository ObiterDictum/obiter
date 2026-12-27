import { afterEach, beforeEach, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./install-hook.mjs', import.meta.url))
let root
let main
let env

function run(command, args, cwd) {
  const { stdout } = spawnSync(command, args, { cwd, env, encoding: 'utf8' })
  return stdout.trim()
}
const git = (cwd, ...args) => run('git', args, cwd)
const install = (cwd) => run(process.execPath, [script], cwd)
const hooksPath = (cwd) => git(cwd, 'config', '--get', 'core.hooksPath')
const sharedConfig = () => readFileSync(join(main, '.git/config'), 'utf8')

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'obiter-hook-'))
  main = join(root, 'main')
  env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => name !== 'CI' && !name.startsWith('GIT_'),
    ),
  )
  Object.assign(env, {
    GIT_CONFIG_GLOBAL: join(root, 'global'),
    GIT_CONFIG_NOSYSTEM: '1',
  })
  writeFileSync(
    join(root, 'global'),
    '[user]\n\tname = Test\n\temail = test@example.invalid\n',
  )
  git(root, 'init', '-q', main)
  git(main, 'commit', '-q', '--allow-empty', '-m', 'first')
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

test('a fresh clone with one worktree keeps the hook out of the shared config', () => {
  expect(install(main)).toContain('on for this worktree only')
  expect(hooksPath(main)).toBe('scripts/hooks')
  expect(sharedConfig()).not.toContain('hooksPath')
})

test('a worktree made from one with the hook starts with its own copy of the setting', () => {
  install(main)
  const later = join(root, 'later')
  git(main, 'worktree', 'add', '-q', '--detach', later)
  expect(hooksPath(later)).toBe('scripts/hooks')
  git(later, 'config', '--worktree', '--unset', 'core.hooksPath')
  expect(hooksPath(later)).toBe('')
  expect(hooksPath(main)).toBe('scripts/hooks')
})

test('a fresh clone with several worktrees gets the hook only where it is installed', () => {
  const linked = join(root, 'linked')
  git(main, 'worktree', 'add', '-q', '--detach', linked)
  expect(install(linked)).toContain('on for this worktree only')
  expect(hooksPath(linked)).toBe('scripts/hooks')
  expect(hooksPath(main)).toBe('')
  expect(git(main, 'status', '--porcelain')).toBe('')
})

test('a shared core.worktree is left alone and the message says checks are off', () => {
  git(main, 'config', 'core.worktree', main)
  const before = sharedConfig()
  const message = install(main)
  expect(message).toContain('Push checks are OFF')
  expect(message).toContain('Run `bun run check` yourself')
  expect(sharedConfig()).toBe(before)
})

test('hooks of your own are left alone and the message says checks are off', () => {
  writeFileSync(join(main, '.git/hooks/pre-commit'), '#!/bin/sh\n')
  expect(install(main)).toContain('Push checks are OFF')
  expect(hooksPath(main)).toBe('')
})
