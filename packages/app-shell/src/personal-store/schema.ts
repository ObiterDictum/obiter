import type { SqlDriver } from './driver'

export interface PersonalStoreMigration {
  version: number
  statements: string[]
}

export const PERSONAL_STORE_MIGRATIONS: readonly PersonalStoreMigration[] = [
  {
    version: 1,
    statements: [
      `create table sessions (
        id text primary key,
        title text not null,
        matter_id text,
        created_at text not null,
        updated_at text not null
      )`,
      `create table turns (
        session_id text not null references sessions(id),
        turn_index integer not null,
        prompt text not null,
        run text not null,
        run_hash text not null,
        completed_at text not null,
        primary key (session_id, turn_index)
      )`,
      `create table answer_actions (
        run_id text primary key,
        action text,
        edit_text text,
        updated_at text not null
      )`,
      `create table memory_items (
        id text primary key,
        scope text not null,
        kind text not null,
        statement text not null,
        state text not null,
        last_applied_at text,
        applied_count integer not null default 0,
        override_count integer not null default 0
      )`,
    ],
  },
]

export async function migrate(driver: SqlDriver) {
  const [row] = await driver.all('pragma user_version')
  const applied = row?.user_version
  const current = typeof applied === 'number' ? applied : 0
  for (const migration of PERSONAL_STORE_MIGRATIONS) {
    if (migration.version <= current) continue
    await driver.exec('begin')
    try {
      for (const statement of migration.statements) await driver.exec(statement)
      await driver.exec(`pragma user_version = ${migration.version}`)
      await driver.exec('commit')
    } catch (error) {
      await driver.exec('rollback')
      throw error
    }
  }
}
