import { API_ERROR_CODES, type ApiErrorCode } from './api-error-codes'
import type { OwnedMatter } from './matter'

export type { ApiErrorCode }

const API_ERROR_CODE_SET = new Set<string>(API_ERROR_CODES)

const DECISION_REFUSALS = [
  'content-control-boundary',
  'no-next-paragraph',
  'section-break',
  'table-cell',
  'undecided-cell-break',
  'undecided-cell-move',
  'undecided-table-row',
] as const
export type DecisionRefusal = (typeof DECISION_REFUSALS)[number]

export interface ApiErrorResponse {
  error: {
    code: ApiErrorCode
    message: string
    requestId: string
    uncoveredMatters?: OwnedMatter[]
    reason?: DecisionRefusal
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isApiErrorCode(value: unknown): value is ApiErrorCode {
  return typeof value === 'string' && API_ERROR_CODE_SET.has(value)
}

export function parseApiErrorResponse(value: unknown): ApiErrorResponse | null {
  if (!isRecord(value)) return null
  const error = value.error
  if (!isRecord(error)) return null
  const { code, message, requestId } = error
  if (!isApiErrorCode(code)) return null
  if (typeof message !== 'string' || message.length === 0) return null
  if (typeof requestId !== 'string' || requestId.length === 0) return null
  const uncoveredMatters =
    code === 'conflict_detected'
      ? parseUncoveredMatters(error.uncoveredMatters)
      : undefined
  const reason =
    code === 'validation_failed'
      ? DECISION_REFUSALS.find((refusal) => refusal === error.reason)
      : undefined
  return {
    error: {
      code,
      message,
      requestId,
      ...(uncoveredMatters ? { uncoveredMatters } : {}),
      ...(reason ? { reason } : {}),
    },
  }
}

function parseUncoveredMatters(value: unknown): OwnedMatter[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined
  const matters: OwnedMatter[] = []
  for (const matter of value) {
    if (
      !isRecord(matter) ||
      typeof matter.matterId !== 'string' ||
      !matter.matterId ||
      typeof matter.title !== 'string' ||
      !matter.title
    )
      return undefined
    matters.push({ matterId: matter.matterId, title: matter.title })
  }
  return matters
}
