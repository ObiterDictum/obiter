import * as SQLite from 'wa-sqlite'
import SQLiteESMFactory from 'wa-sqlite/dist/wa-sqlite.mjs'
import { AccessHandlePoolVFS } from 'wa-sqlite/src/examples/AccessHandlePoolVFS.js'
import wasmUrl from 'wa-sqlite/dist/wa-sqlite.wasm?url'
import type { SqlRow, SqlValue } from './driver'
import type { StoreWorkerMessage, StoreWorkerReply } from './engine-protocol'

interface StoreWorkerScope {
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<StoreWorkerMessage>) => void,
  ): void
  postMessage(message: StoreWorkerReply): void
}

declare const self: StoreWorkerScope

let api: SQLiteAPI | null = null
let database: number | null = null

function openDatabase(filename: string) {
  const ready = (async () => {
    if (!api) {
      const module = await SQLiteESMFactory({ locateFile: () => wasmUrl })
      const sqlite = SQLite.Factory(module)
      const vfs = new AccessHandlePoolVFS('/obiter-personal-store')
      await vfs.isReady
      sqlite.vfs_register(vfs, true)
      api = sqlite
    }
    return api
  })()
  return ready.then(async (sqlite) => {
    database = await sqlite.open_v2(filename)
  })
}

function open() {
  if (api === null || database === null)
    throw new Error('The personal store database is not open.')
  return { sqlite: api, db: database }
}

function storedValue(value: unknown): SqlValue {
  if (value === null || typeof value === 'string' || typeof value === 'number')
    return value
  throw new Error('The personal store database returned an unexpected value.')
}

async function query(sql: string, params: SqlValue[]): Promise<SqlRow[]> {
  const { sqlite, db } = open()
  const result: { rows: unknown[][]; columns: string[] } =
    await sqlite.execWithParams(db, sql, params)
  return result.rows.map((row) =>
    Object.fromEntries(
      result.columns.map((column, index) => [column, storedValue(row[index])]),
    ),
  )
}

async function respond(message: StoreWorkerMessage): Promise<StoreWorkerReply> {
  const { id, body } = message
  if (body.kind === 'open') {
    await openDatabase(body.filename)
    return { id }
  }
  const { sqlite, db } = open()
  switch (body.kind) {
    case 'exec':
      await sqlite.exec(db, body.sql)
      return { id }
    case 'all':
      return { id, rows: await query(body.sql, body.params) }
    case 'run':
      await sqlite.run(db, body.sql, body.params)
      return { id }
    case 'close':
      await sqlite.close(db)
      database = null
      return { id }
  }
}

let queue: Promise<void> = Promise.resolve()

self.addEventListener('message', (event) => {
  const message = event.data
  queue = queue
    .then(() => respond(message))
    .then(
      (reply) => self.postMessage(reply),
      (error: unknown) =>
        self.postMessage({
          id: message.id,
          error:
            error instanceof Error
              ? error.message
              : 'The personal store database failed.',
        }),
    )
})
