import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'

const HOOKS = 'scripts/hooks'

function git(...args) {
  const { status, stdout, stderr } = spawnSync('git', args, {
    encoding: 'utf8',
  })
  return { ok: status === 0, text: stdout.trim(), error: stderr.trim() }
}

const setting = (scope, ...args) =>
  git('config', ...scope, '--get', ...args).text

function reasonNotEnabled() {
  const configured = setting([], 'core.hooksPath')
  if (configured === HOOKS) return null
  if (configured) return `core.hooksPath is already ${configured}`
  const existing = join(git('rev-parse', '--git-common-dir').text, 'hooks')
  let own = []
  try {
    own = readdirSync(existing).filter((name) => !name.endsWith('.sample'))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  if (own.length > 0) return `you have your own hooks in ${existing}`
  if (setting(['--type=bool'], 'extensions.worktreeConfig') !== 'true') {
    if (
      setting(['--local', '--type=bool'], 'core.bare') === 'true' ||
      setting(['--local'], 'core.worktree')
    )
      return 'this repository shares core.bare or core.worktree between worktrees, so a setting for one worktree is not safe to turn on'
    const enabled = git(
      'config',
      '--local',
      'extensions.worktreeConfig',
      'true',
    )
    if (!enabled.ok) return enabled.error
  }
  const written = git('config', '--worktree', 'core.hooksPath', HOOKS)
  if (!written.ok) return written.error
  console.log(
    'Push checks are on for this worktree only (scripts/hooks/pre-push).',
  )
  return null
}

if (!process.env.CI && git('rev-parse', '--git-dir').ok) {
  const reason = reasonNotEnabled()
  if (reason)
    console.log(
      `Push checks are OFF: ${reason}.\nRun \`bun run check\` yourself before every push.`,
    )
}
