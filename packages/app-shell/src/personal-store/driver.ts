export type SqlValue = string | number | null
export type SqlRow = Record<string, SqlValue>

export interface SqlDriver {
  exec(sql: string): Promise<void>
  all(sql: string, params?: SqlValue[]): Promise<SqlRow[]>
  run(sql: string, params?: SqlValue[]): Promise<void>
  close(): Promise<void>
}

export function rowValue(row: SqlRow, column: string): SqlValue {
  const value = row[column]
  if (value === undefined)
    throw new Error(`Stored row is missing the ${column} column.`)
  return value
}

export function textValue(row: SqlRow, column: string): string {
  const value = rowValue(row, column)
  if (typeof value !== 'string')
    throw new Error(`Stored row has a non-text ${column} column.`)
  return value
}

export function nullableTextValue(row: SqlRow, column: string): string | null {
  const value = rowValue(row, column)
  if (value === null) return null
  if (typeof value !== 'string')
    throw new Error(`Stored row has a non-text ${column} column.`)
  return value
}
