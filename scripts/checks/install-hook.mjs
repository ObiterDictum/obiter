import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'

const HOOKS = 'scripts/hooks'
const git = (...args) => spawnSync('git', args, { encoding: 'utf8' })

function install() {
  const configured = git('config', '--get', 'core.hooksPath').stdout.trim()
  if (configured === HOOKS) return
  if (configured)
    return `core.hooksPath is already ${configured}; push checks were not enabled`
  const existing = join(
    git('rev-parse', '--git-common-dir').stdout.trim(),
    'hooks',
  )
  let own = []
  try {
    own = readdirSync(existing).filter((name) => !name.endsWith('.sample'))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  if (own.length > 0)
    return `you have your own hooks in ${existing}; push checks were not enabled`
  const result = git('config', '--worktree', 'core.hooksPath', HOOKS)
  return result.status === 0
    ? 'push checks enabled for this worktree only (scripts/hooks/pre-push)'
    : `push checks were not enabled: ${result.stderr.trim()}`
}

if (!process.env.CI && git('rev-parse', '--git-dir').status === 0) {
  const message = install()
  if (message) console.log(message)
}
