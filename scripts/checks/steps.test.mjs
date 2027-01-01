import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { YAML } from 'bun'
import { ciSteps, runSteps } from './steps.mjs'

const workflow = YAML.parse(
  readFileSync(
    new URL('../../.github/workflows/ci.yml', import.meta.url),
    'utf8',
  ),
)
const install = { name: 'Install dependencies', run: 'bun install' }
const jobs = (...steps) => ({
  jobs: { builds: { steps: [install, ...steps] } },
})

describe('steps taken from ci.yml', () => {
  test('types, dead code, formatting and lint are all run', () => {
    expect(ciSteps(workflow, 'static').map(({ name }) => name)).toEqual(
      expect.arrayContaining([
        'Check for dead code',
        'Typecheck',
        'Format check',
        'Lint',
      ]),
    )
  })

  test('a step added to ci.yml is run without editing the command', () => {
    const steps = ciSteps(
      jobs({ name: 'New check', run: 'bun new.mjs' }),
      'builds',
    )
    expect(steps.at(-1)).toMatchObject({
      name: 'New check',
      run: 'bun new.mjs',
    })
  })

  test('a step that needs a CI-only value is refused, not run wrongly', () => {
    const step = { name: 'Secret', run: ['echo $', '{{ secrets.X }}'].join('') }
    expect(() => ciSteps(jobs(step), 'builds')).toThrow('only CI has')
  })

  test('a renamed job is refused rather than skipped', () => {
    expect(() => ciSteps({ jobs: {} }, 'builds')).toThrow('no builds job')
  })
})

describe('running the steps', () => {
  const step = (name) => ({ name, run: name, fix: `fix ${name}` })
  const failing =
    (...names) =>
    async (run) => ({
      passed: !names.includes(run),
      output: '',
    })
  const failures = (results) =>
    results.filter(({ passed }) => !passed).map(({ name }) => name)

  test('every failure is reported, not only the first', async () => {
    const steps = ['Typecheck', 'Format check', 'Lint'].map(step)
    const results = await runSteps(
      steps,
      failing('Typecheck', 'Lint'),
      () => {},
    )
    expect(failures(results)).toEqual(['Typecheck', 'Lint'])
  })
})
