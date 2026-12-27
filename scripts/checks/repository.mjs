import { execFileSync } from 'node:child_process'

export function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim()
}

export function leaveHookRepository() {
  for (const name of git('rev-parse', '--local-env-vars').split('\n'))
    delete process.env[name]
}

export const isClean = () => git('status', '--porcelain') === ''

export const passedTreeFile = () =>
  git('rev-parse', '--git-path', 'obiter-checks-passed')
