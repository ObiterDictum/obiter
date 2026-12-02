import type { SqlDriver, SqlRow, SqlValue } from './driver'
import type {
  StoreWorkerBody,
  StoreWorkerMessage,
  StoreWorkerReply,
} from './engine-protocol'

export async function openWorkerDriver(filename: string): Promise<SqlDriver> {
  if (typeof Worker === 'undefined')
    throw new Error('The personal store needs a browser worker.')
  const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), {
    type: 'module',
  })
  const pending = new Map<
    number,
    { resolve: (rows: SqlRow[]) => void; reject: (error: Error) => void }
  >()
  let nextId = 0

  const failAll = (message: string) => {
    for (const entry of pending.values()) entry.reject(new Error(message))
    pending.clear()
  }

  worker.addEventListener(
    'message',
    (event: MessageEvent<StoreWorkerReply>) => {
      const entry = pending.get(event.data.id)
      if (!entry) return
      pending.delete(event.data.id)
      if (event.data.error) entry.reject(new Error(event.data.error))
      else entry.resolve(event.data.rows ?? [])
    },
  )
  worker.addEventListener('error', () => {
    failAll('The personal store worker stopped.')
  })

  const send = (body: StoreWorkerBody) =>
    new Promise<SqlRow[]>((resolve, reject) => {
      const id = nextId
      nextId += 1
      pending.set(id, { resolve, reject })
      const message: StoreWorkerMessage = { id, body }
      worker.postMessage(message)
    })

  await send({ kind: 'open', filename })

  return {
    async exec(sql) {
      await send({ kind: 'exec', sql })
    },
    async all(sql, params?: SqlValue[]) {
      return send({ kind: 'all', sql, params: params ?? [] })
    },
    async run(sql, params?: SqlValue[]) {
      await send({ kind: 'run', sql, params: params ?? [] })
    },
    async close() {
      try {
        await send({ kind: 'close' })
      } finally {
        failAll('The personal store was closed.')
        worker.terminate()
      }
    },
  }
}
