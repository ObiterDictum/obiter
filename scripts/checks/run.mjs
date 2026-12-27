import { spawn } from 'node:child_process'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { YAML } from 'bun'
import { ciSteps, runSteps } from './steps.mjs'
import {
  git,
  isClean,
  leaveHookRepository,
  passedTreeFile,
} from './repository.mjs'

process.chdir(fileURLToPath(new URL('../..', import.meta.url)))
leaveHookRepository()

const workflow = YAML.parse(readFileSync('.github/workflows/ci.yml', 'utf8'))
const staticSteps = ciSteps(workflow, 'static')
const buildSteps = ciSteps(workflow, 'builds')
const head = git('rev-parse', 'HEAD')
const tree = git('rev-parse', 'HEAD^{tree}')
const cleanAtStart = isClean()

rmSync(passedTreeFile(), { force: true })
for (const output of ['apps/web/dist', 'apps/desktop/out'])
  rmSync(output, { recursive: true, force: true })

function execute(command) {
  return new Promise((resolve, reject) => {
    const child = spawn('bash', ['-eo', 'pipefail', '-c', command], {
      env: { ...process.env, GITHUB_SHA: head },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    child.stdout.on('data', (chunk) => (output += chunk))
    child.stderr.on('data', (chunk) => (output += chunk))
    child.on('error', reject)
    child.on('close', (code) => resolve({ passed: code === 0, output }))
  })
}

const install = staticSteps.shift()
const [installed] = await runSteps([install], execute)
const results = installed.passed
  ? (
      await Promise.all([
        runSteps(staticSteps, execute),
        runSteps(buildSteps.slice(1), execute),
      ])
    ).flat()
  : [installed]

const behind = Number(
  git('for-each-ref', 'refs/remotes/origin/dev') === ''
    ? 0
    : git('rev-list', '--count', 'HEAD..origin/dev'),
)
if (behind > 0)
  console.log(
    `\nNote: this branch is ${behind} commits behind origin/dev as last fetched. CI tests it merged with dev, so it can still fail there.`,
  )

const failed = results.filter((result) => !result.passed)
if (failed.length > 0) {
  console.error(`\n${failed.length} failed. Fix these before pushing:`)
  for (const { name, fix } of failed) console.error(`  ${name}: ${fix}`)
  process.exit(1)
}
if (cleanAtStart && isClean() && git('rev-parse', 'HEAD^{tree}') === tree) {
  writeFileSync(passedTreeFile(), tree)
  console.log(`\nAll checks passed for ${head.slice(0, 9)}.`)
} else
  console.log(
    '\nAll checks passed, but with uncommitted changes. Commit them; the push checks the commit.',
  )
