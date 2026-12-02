import type { SqlRow, SqlValue } from './driver'

export type StoreWorkerBody =
  | { kind: 'open'; filename: string }
  | { kind: 'exec'; sql: string }
  | { kind: 'all'; sql: string; params: SqlValue[] }
  | { kind: 'run'; sql: string; params: SqlValue[] }
  | { kind: 'close' }

export interface StoreWorkerMessage {
  id: number
  body: StoreWorkerBody
}

export interface StoreWorkerReply {
  id: number
  rows?: SqlRow[]
  error?: string
}
