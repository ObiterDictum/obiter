import { afterEach, describe, expect, it } from 'bun:test'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  agentSessionRunSchema,
  agentSessionSchema,
  type AgentSessionRun,
} from '@obiter/contracts'
import {
  completedRun,
  caseLawEvidence,
  reportedQuotedClaim,
  timestamp,
} from '@obiter/contracts/agent-session-test-fixtures'
import { contentCipher, generateContentKey } from './cipher'
import { openPersonalStore, type PersonalStore } from './store'
import {
  bunSqliteDriver,
  storedRun,
  storedTableNames,
  storedValues,
} from './personal-store-test-support'

const directories: string[] = []

async function storePath() {
  const directory = await mkdtemp(join(tmpdir(), 'obiter-personal-store-'))
  directories.push(directory)
  return join(directory, 'personal-store.sqlite3')
}

const session = agentSessionSchema.parse({
  id: 'session_1',
  matterId: null,
  title: 'Contract frustration',
  mode: 'supervised',
  taint: 'clean',
  turnCount: 1,
  activeRunId: null,
  createdAt: timestamp,
  updatedAt: timestamp,
})

const caseLawParagraph =
  'The court recorded that the clause is unfair on these facts.'

const judgment = async () => caseLawParagraph

function caseLawRun() {
  return agentSessionRunSchema.parse(
    completedRun({
      evidence: [caseLawEvidence],
      deliverables: [{ kind: 'prose', claims: [reportedQuotedClaim()] }],
    }),
  )
}

function claimedQuote(run: AgentSessionRun) {
  if (run.status !== 'completed') throw new Error('Expected a completed run.')
  const [block] = run.deliverables
  if (block?.kind !== 'prose') throw new Error('Expected a prose block.')
  const [claim] = block.claims
  if (claim?.kind !== 'quoted') throw new Error('Expected a quoted claim.')
  return claim.quote
}

async function openStore(
  path: string,
  key: CryptoKey,
  readParagraph: (
    authorityId: string,
    paragraph: number,
  ) => Promise<string | null> = judgment,
) {
  return openPersonalStore({
    driver: bunSqliteDriver(path),
    key,
    readParagraph,
  })
}

async function recordCaseLawTurn(store: PersonalStore) {
  await store.recordTurn({ session, run: caseLawRun(), index: 0 })
}

afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((directory) =>
        rm(directory, { recursive: true, force: true }).catch(() => undefined),
      ),
  )
})

describe('personal store', () => {
  it('migrates an empty store forward so every table exists', async () => {
    const path = await storePath()
    const store = await openStore(path, await generateContentKey())
    await store.close()

    expect(storedTableNames(path)).toEqual([
      'answer_actions',
      'memory_items',
      'sessions',
      'turns',
    ])
  })

  it('seals a prompt so its marker never appears in the stored bytes', async () => {
    const path = await storePath()
    const store = await openStore(path, await generateContentKey())
    const marker = 'private-prompt-marker-2f9c'
    await store.recordTurn({
      session,
      run: agentSessionRunSchema.parse(
        completedRun({ goal: `Explain ${marker}` }),
      ),
      index: 0,
    })
    await store.close()

    const bytes = (await readFile(path)).toString('utf8')
    expect(bytes).not.toContain(marker)
    expect(
      storedValues(path).some(
        (value) => typeof value === 'string' && value.includes('v1.'),
      ),
    ).toBe(true)
  })

  it('stores a case law reference instead of the quoted judgment text', async () => {
    const path = await storePath()
    const key = await generateContentKey()
    const store = await openPersonalStore({
      driver: bunSqliteDriver(path),
      key,
      readParagraph: judgment,
    })
    await recordCaseLawTurn(store)
    await store.close()

    const stored = await (await contentCipher(key)).open(storedRun(path))
    expect(stored).toContain('[[case-law:')
    expect(stored).not.toContain('the clause is unfair')
    expect(storedValues(path).join('\n')).not.toContain('the clause is unfair')
  })

  it('restores the quoted judgment text from the judgment API on reopen', async () => {
    const path = await storePath()
    const store = await openStore(path, await generateContentKey())
    await recordCaseLawTurn(store)
    const detail = await store.readSession('session_1')
    await store.close()

    const [turn] = detail?.turns ?? []
    if (!turn) throw new Error('Expected a restored turn.')
    expect(turn.unresolved).toEqual([])
    expect(claimedQuote(turn.run)).toBe('the clause is unfair')
    expect(turn.prompt).toBe('Summarise the relevant rule.')
  })

  it('withholds only the quotation whose judgment text no longer matches the stored hash', async () => {
    const path = await storePath()
    const key = await generateContentKey()
    const store = await openStore(path, key)
    await recordCaseLawTurn(store)
    await store.close()

    const reopened = await openStore(
      path,
      key,
      async () =>
        'The court recorded that the clause is unworkable on these facts.',
    )
    const detail = await reopened.readSession('session_1')
    await reopened.close()

    const [turn] = detail?.turns ?? []
    if (!turn) throw new Error('Expected a stored turn.')
    expect(turn.unresolved).toHaveLength(1)
    expect(turn.unresolved[0]?.authorityId).toBe('case-law-1')
    expect(turn.unresolved[0]?.paragraphNumber).toBe(7)
    expect(claimedQuote(turn.run)).toStartWith('[[case-law:')
    expect(JSON.stringify(turn.run)).not.toContain('the clause is unfair')
  })

  it('withholds the quotation when the judgment API cannot be read', async () => {
    const path = await storePath()
    const key = await generateContentKey()
    const store = await openStore(path, key)
    await recordCaseLawTurn(store)
    await store.close()

    const reopened = await openStore(path, key, async () => {
      throw new Error('The judgment API is unavailable.')
    })
    const detail = await reopened.readSession('session_1')
    await reopened.close()

    const [turn] = detail?.turns ?? []
    if (!turn) throw new Error('Expected a stored turn.')
    expect(turn.unresolved[0]?.authorityId).toBe('case-law-1')
  })

  it('keeps answer actions and sessions after the store is closed and reopened', async () => {
    const path = await storePath()
    const key = await generateContentKey()
    const first = await openPersonalStore({
      driver: bunSqliteDriver(path),
      key,
      readParagraph: judgment,
    })
    await first.recordTurn({ session, run: caseLawRun(), index: 0 })
    first.saveAnswerAction('run_1', 'accepted')
    first.saveAnswerEdit('run_1', 'Edited answer')
    await first.flush()
    await first.close()

    const second = await openPersonalStore({
      driver: bunSqliteDriver(path),
      key,
      readParagraph: judgment,
    })
    const action = second.answerAction('run_1')
    const sessions = await second.listSessions()
    await second.close()

    expect(action).toMatchObject({
      action: 'accepted',
      editText: 'Edited answer',
    })
    expect(sessions.map((item) => item.title)).toEqual(['Contract frustration'])
  })

  it('records a turn once so a repeated poll does not rewrite it', async () => {
    const path = await storePath()
    const store = await openStore(path, await generateContentKey())
    expect(
      await store.recordTurn({ session, run: caseLawRun(), index: 0 }),
    ).toBe(true)
    expect(
      await store.recordTurn({ session, run: caseLawRun(), index: 0 }),
    ).toBe(false)
    await store.close()
  })

  it('stores nothing by calling the network', async () => {
    const path = await storePath()
    const calls: string[] = []
    const original = globalThis.fetch
    globalThis.fetch = ((input: RequestInfo | URL) => {
      calls.push(String(input))
      throw new Error('The personal store must not use the network.')
    }) as unknown as typeof fetch
    try {
      const store = await openStore(path, await generateContentKey())
      await recordCaseLawTurn(store)
      store.saveAnswerAction('run_1', 'rejected')
      await store.flush()
      await store.listSessions()
      await store.close()
    } finally {
      globalThis.fetch = original
    }
    expect(calls).toEqual([])
  })
})
