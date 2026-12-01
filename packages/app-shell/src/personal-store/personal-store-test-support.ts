import { Database } from 'bun:sqlite'
import type { SqlDriver, SqlRow, SqlValue } from './driver'
import type { PersonalStore, StoredAnswerAction } from './store'

export function bunSqliteDriver(path: string): SqlDriver {
  const database = new Database(path)
  return {
    async exec(sql) {
      database.exec(sql)
    },
    async all(sql, params: SqlValue[] = []) {
      return database.query<SqlRow, SqlValue[]>(sql).all(...params)
    },
    async run(sql, params: SqlValue[] = []) {
      database.run(sql, params)
    },
    async close() {
      database.close()
    },
  }
}

export function storedTableNames(path: string) {
  const database = new Database(path, { readonly: true })
  try {
    return database
      .query<{ name: string }, []>(
        "select name from sqlite_master where type = 'table' order by name",
      )
      .all()
      .map((row) => row.name)
  } finally {
    database.close()
  }
}

export function storedRun(path: string) {
  const database = new Database(path, { readonly: true })
  try {
    const [row] = database
      .query<{ run: string }, []>('select run from turns')
      .all()
    if (!row) throw new Error('No stored turn was found.')
    return row.run
  } finally {
    database.close()
  }
}

export function storedValues(path: string) {
  const database = new Database(path, { readonly: true })
  try {
    const values: SqlValue[] = []
    for (const table of storedTableNames(path)) {
      for (const row of database.query(`select * from "${table}"`).values())
        for (const value of row)
          if (typeof value === 'string') values.push(value)
    }
    return values
  } finally {
    database.close()
  }
}

export function memoryPersonalStore(): PersonalStore {
  const actions = new Map<string, StoredAnswerAction>()
  return {
    async recordTurn() {
      return false
    },
    async listSessions() {
      return []
    },
    async readSession() {
      return null
    },
    answerAction(runId) {
      return actions.get(runId) ?? null
    },
    saveAnswerAction(runId, action, at = new Date().toISOString()) {
      actions.set(runId, {
        action,
        at,
        editText: actions.get(runId)?.editText ?? null,
      })
    },
    saveAnswerEdit(runId, text) {
      actions.set(runId, {
        action: actions.get(runId)?.action ?? '',
        at: new Date().toISOString(),
        editText: text,
      })
    },
    deleteAnswerAction(runId) {
      actions.delete(runId)
    },
    async flush() {},
    async close() {},
  }
}
