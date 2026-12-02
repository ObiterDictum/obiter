import { afterEach, describe, expect, it } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { timestamp } from '@obiter/contracts/agent-session-test-fixtures'
import { generateContentKey } from '../personal-store/cipher'
import {
  personalAnswerActionStorage,
  readAnswerAction,
  readAnswerEdit,
  writeAnswerAction,
  writeAnswerEdit,
} from './agent-answer-actions'
import { bunSqliteDriver } from '../personal-store/personal-store-test-support'
import { openPersonalStore, type PersonalStore } from '../personal-store/store'

const directories: string[] = []

async function storePath() {
  const directory = await mkdtemp(join(tmpdir(), 'obiter-answer-actions-'))
  directories.push(directory)
  return join(directory, 'personal-store.sqlite3')
}

async function openStore(path: string, key: CryptoKey): Promise<PersonalStore> {
  return openPersonalStore({
    driver: bunSqliteDriver(path),
    key,
    readParagraph: async () => null,
  })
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

describe('answer actions in the personal store', () => {
  it('keeps an accepted answer after the store is reopened', async () => {
    const path = await storePath()
    const key = await generateContentKey()
    const store = await openStore(path, key)
    writeAnswerAction(personalAnswerActionStorage(store), {
      runId: 'run_1',
      action: 'accepted',
      at: timestamp,
    })
    await store.flush()
    await store.close()

    const reopened = await openStore(path, key)
    const action = readAnswerAction(
      personalAnswerActionStorage(reopened),
      'run_1',
    )
    await reopened.close()

    expect(action).toEqual({
      runId: 'run_1',
      action: 'accepted',
      at: timestamp,
    })
  })

  it('keeps the edited answer beside the action that recorded it', async () => {
    const path = await storePath()
    const store = await openStore(path, await generateContentKey())
    const storage = personalAnswerActionStorage(store)
    writeAnswerAction(storage, {
      runId: 'run_2',
      action: 'edited',
      at: timestamp,
    })
    writeAnswerEdit(storage, 'run_2', 'The edited answer.')
    await store.flush()
    await store.close()

    expect(readAnswerEdit(storage, 'run_2')).toBe('The edited answer.')
    expect(readAnswerAction(storage, 'run_2')?.action).toBe('edited')
  })

  it('reads nothing for a run that was never actioned', async () => {
    const path = await storePath()
    const store = await openStore(path, await generateContentKey())
    const storage = personalAnswerActionStorage(store)

    expect(readAnswerAction(storage, 'run_3')).toBeNull()
    expect(readAnswerEdit(storage, 'run_3')).toBeNull()
    await store.close()
  })
})
