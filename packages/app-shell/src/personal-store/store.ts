import type { AgentSession, AgentSessionRun } from '@obiter/contracts'
import { agentSessionRunSchema } from '@obiter/contracts'
import { contentCipher, textHash } from './cipher'
import {
  restoreCaseLawQuotes,
  stripCaseLawQuotes,
  type CaseLawQuoteReference,
  type JudgmentParagraphReader,
} from './case-law'
import { nullableTextValue, textValue, type SqlDriver } from './driver'
import { migrate } from './schema'

export interface PersonalStoreSession {
  id: string
  title: string
  matterId: string | null
  createdAt: string
  updatedAt: string
}

export type PersonalStoreTurn =
  | {
      status: 'restored'
      prompt: string
      completedAt: string
      run: AgentSessionRun
    }
  | {
      status: 'unavailable'
      prompt: string
      completedAt: string
      references: CaseLawQuoteReference[]
    }

export interface PersonalStoreSessionDetail {
  session: PersonalStoreSession
  turns: PersonalStoreTurn[]
}

export interface StoredAnswerAction {
  action: string
  at: string
  editText: string | null
}

export interface RecordedTurn {
  session: AgentSession
  run: AgentSessionRun
  index: number
}

export interface PersonalStore {
  recordTurn(turn: RecordedTurn): Promise<boolean>
  listSessions(): Promise<PersonalStoreSession[]>
  readSession(id: string): Promise<PersonalStoreSessionDetail | null>
  answerAction(runId: string): StoredAnswerAction | null
  saveAnswerAction(runId: string, action: string, at?: string): void
  saveAnswerEdit(runId: string, text: string): void
  deleteAnswerAction(runId: string): void
  flush(): Promise<void>
  close(): Promise<void>
}

const UPSERT_ACTION = `insert into answer_actions (run_id, action, edit_text, updated_at)
  values (?, ?, ?, ?)
  on conflict(run_id) do update set
    action = coalesce(excluded.action, answer_actions.action),
    edit_text = coalesce(excluded.edit_text, answer_actions.edit_text),
    updated_at = excluded.updated_at`
const UPSERT_SESSION = `insert into sessions (id, title, matter_id, created_at, updated_at)
  values (?, ?, ?, ?, ?)
  on conflict(id) do update set
    title = excluded.title,
    matter_id = excluded.matter_id,
    updated_at = max(sessions.updated_at, excluded.updated_at)`

export async function openPersonalStore(options: {
  driver: SqlDriver
  key: CryptoKey
  readParagraph: JudgmentParagraphReader
}): Promise<PersonalStore> {
  const { driver, key, readParagraph } = options
  const cipher = await contentCipher(key)
  await migrate(driver)

  const actions = new Map<string, StoredAnswerAction>()
  let pending: Promise<void> = Promise.resolve()
  let failure: Error | null = null
  const enqueue = (work: () => Promise<void>) => {
    pending = pending.then(work).catch((error: unknown) => {
      const reason =
        error instanceof Error
          ? error
          : new Error('The personal store write failed.')
      failure = reason
      console.warn('personal_store_write_failed', { reason: reason.message })
    })
  }
  const persistAction = async (
    runId: string,
    action: string | null,
    editText: string | null,
    at: string,
  ) => {
    await driver.run(UPSERT_ACTION, [
      runId,
      action === null ? null : await cipher.seal(action),
      editText === null ? null : await cipher.seal(editText),
      at,
    ])
  }
  for (const row of await driver.all(
    'select run_id, action, edit_text, updated_at from answer_actions',
  )) {
    const sealedAction = nullableTextValue(row, 'action')
    const sealedEdit = nullableTextValue(row, 'edit_text')
    actions.set(textValue(row, 'run_id'), {
      action: sealedAction === null ? '' : await cipher.open(sealedAction),
      at: textValue(row, 'updated_at'),
      editText: sealedEdit === null ? null : await cipher.open(sealedEdit),
    })
  }

  const storeSession = async (session: AgentSession) => {
    await driver.run(UPSERT_SESSION, [
      session.id,
      await cipher.seal(session.title),
      session.matterId,
      session.createdAt,
      session.updatedAt,
    ])
  }

  return {
    async recordTurn({ session, run, index }) {
      await storeSession(session)
      const payload = JSON.stringify(await stripCaseLawQuotes(run))
      const runHash = await textHash(payload)
      const [existing] = await driver.all(
        'select run_hash from turns where session_id = ? and turn_index = ?',
        [session.id, index],
      )
      if (existing && textValue(existing, 'run_hash') === runHash) return false
      await driver.run(
        `insert into turns (session_id, turn_index, prompt, run, run_hash, completed_at)
        values (?, ?, ?, ?, ?, ?)
        on conflict(session_id, turn_index) do update set
          prompt = excluded.prompt,
          run = excluded.run,
          run_hash = excluded.run_hash,
          completed_at = excluded.completed_at`,
        [
          session.id,
          index,
          await cipher.seal(run.goal),
          await cipher.seal(payload),
          runHash,
          run.finishedAt ?? run.createdAt,
        ],
      )
      return true
    },

    async listSessions() {
      const rows = await driver.all(
        'select id, title, matter_id, created_at, updated_at from sessions order by updated_at desc',
      )
      return Promise.all(
        rows.map(async (row) => ({
          id: textValue(row, 'id'),
          title: await cipher.open(textValue(row, 'title')),
          matterId: nullableTextValue(row, 'matter_id'),
          createdAt: textValue(row, 'created_at'),
          updatedAt: textValue(row, 'updated_at'),
        })),
      )
    },

    async readSession(id) {
      const [row] = await driver.all(
        'select id, title, matter_id, created_at, updated_at from sessions where id = ?',
        [id],
      )
      if (!row) return null
      const session: PersonalStoreSession = {
        id: textValue(row, 'id'),
        title: await cipher.open(textValue(row, 'title')),
        matterId: nullableTextValue(row, 'matter_id'),
        createdAt: textValue(row, 'created_at'),
        updatedAt: textValue(row, 'updated_at'),
      }
      const turns: PersonalStoreTurn[] = []
      for (const turn of await driver.all(
        'select prompt, run, completed_at from turns where session_id = ? order by turn_index',
        [id],
      )) {
        const prompt = await cipher.open(textValue(turn, 'prompt'))
        const completedAt = textValue(turn, 'completed_at')
        const run = agentSessionRunSchema.parse(
          JSON.parse(await cipher.open(textValue(turn, 'run'))),
        )
        const restored = await restoreCaseLawQuotes(run, readParagraph)
        turns.push(
          restored.status === 'restored'
            ? { status: 'restored', prompt, completedAt, run: restored.run }
            : {
                status: 'unavailable',
                prompt,
                completedAt,
                references: restored.references,
              },
        )
      }
      return { session, turns }
    },

    answerAction(runId) {
      return actions.get(runId) ?? null
    },

    saveAnswerAction(runId, action, at = new Date().toISOString()) {
      const previous = actions.get(runId)
      actions.set(runId, { action, at, editText: previous?.editText ?? null })
      enqueue(() => persistAction(runId, action, null, at))
    },

    saveAnswerEdit(runId, text) {
      const at = new Date().toISOString()
      const previous = actions.get(runId)
      actions.set(runId, {
        action: previous?.action ?? '',
        at,
        editText: text,
      })
      enqueue(() => persistAction(runId, null, text, at))
    },

    deleteAnswerAction(runId) {
      actions.delete(runId)
      enqueue(async () => {
        await driver.run('delete from answer_actions where run_id = ?', [runId])
      })
    },

    async flush() {
      await pending
      if (failure) {
        const error = failure
        failure = null
        throw error
      }
    },

    async close() {
      await pending
      await driver.close()
    },
  }
}
