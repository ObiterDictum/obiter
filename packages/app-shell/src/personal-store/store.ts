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

export interface PersonalStoreTurn {
  prompt: string
  completedAt: string
  run: AgentSessionRun
  unresolved: CaseLawQuoteReference[]
}

export interface PersonalStoreSessionDetail {
  session: PersonalStoreSession
  turns: PersonalStoreTurn[]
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
  close(): Promise<void>
}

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
        turns.push({ prompt, completedAt, ...restored })
      }
      return { session, turns }
    },

    async close() {
      await driver.close()
    },
  }
}
