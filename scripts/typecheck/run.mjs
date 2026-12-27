import { spawn } from 'node:child_process'
import { existsSync, globSync, readFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../..', import.meta.url))
const tsc = join(root, 'node_modules/typescript/bin/tsc')
const cache = join(root, 'node_modules/.cache/tsc')
const readJson = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'))

const projects = [
  ...readJson('package.json')
    .workspaces.flatMap((pattern) =>
      globSync(`${pattern}/package.json`, { cwd: root }),
    )
    .filter((manifest) => readJson(manifest).scripts?.typecheck)
    .map((manifest) => manifest.replace(/package\.json$/u, 'tsconfig.json')),
  'scripts/redact-acceptance/tsconfig.json',
  'scripts/tsconfig.json',
]
const missing = projects.filter((project) => !existsSync(join(root, project)))
if (missing.length > 0) throw new Error(`no such project: ${missing}`)

function check(project) {
  const name = project.replace(/\/tsconfig\.json$/u, '').replaceAll('/', '-')
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        tsc,
        '--noEmit',
        '--incremental',
        '--tsBuildInfoFile',
        join(cache, `${name}.tsbuildinfo`),
        '-p',
        project,
      ],
      { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] },
    )
    let output = ''
    child.stdout.on('data', (chunk) => (output += chunk))
    child.stderr.on('data', (chunk) => (output += chunk))
    child.on('error', reject)
    child.on('close', (code) => resolve({ project, code, output }))
  })
}

const queue = [...projects]
const results = []
async function drain() {
  for (let next = queue.shift(); next; next = queue.shift())
    results.push(await check(next))
}
await Promise.all(
  Array.from({ length: Math.min(4, availableParallelism()) }, drain),
)

const failed = results.filter((result) => result.code !== 0)
for (const { project, output } of failed)
  console.error(`\n${project}\n${output}`)
console.log(
  `typecheck: ${results.length - failed.length}/${results.length} projects passed`,
)
process.exit(failed.length > 0 ? 1 : 0)
