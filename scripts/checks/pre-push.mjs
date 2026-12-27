import { readFileSync } from 'node:fs'
import {
  git,
  isClean,
  leaveHookRepository,
  passedTreeFile,
} from './repository.mjs'

const updates = readFileSync(0, 'utf8')
leaveHookRepository()

const head = git('rev-parse', 'HEAD')
let passedTree = null
try {
  passedTree = readFileSync(passedTreeFile(), 'utf8')
} catch (error) {
  if (error.code !== 'ENOENT') throw error
}

const unchecked = updates
  .split('\n')
  .filter(Boolean)
  .map((line) => line.split(' ')[1])
  .filter(
    (sha) =>
      !/^0+$/u.test(sha) &&
      git('rev-list', '-1', sha, '--not', '--remotes') !== '' &&
      git('rev-parse', `${sha}^{tree}`) !== passedTree,
  )

if (unchecked.length > 0) {
  if (unchecked.some((sha) => git('rev-parse', `${sha}^{commit}`) !== head)) {
    console.error(
      'Push stopped: the checks only cover the commit you have checked out. Check out the branch you are pushing, then push again.',
    )
    process.exit(1)
  }
  if (!isClean()) {
    console.error(
      'Push stopped: uncommitted or untracked files would make the checks test something other than the commit you are pushing. Commit or remove them, then push again.',
    )
    process.exit(1)
  }
  console.log('Running the checks CI will run (`bun run check`).')
  await import('./run.mjs')
}
