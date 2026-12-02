import { useState, type FormEvent } from 'react'
import {
  agentSessionAnswerActionSchema,
  type AgentSessionAnswerAction,
  type AgentSessionRun,
} from '@obiter/contracts'
import { Button } from '@obiter/ui'
import { usePersonalStore } from '../personal-store/device-store'
import type { PersonalStore } from '../personal-store/store'

type CompletedRun = Extract<AgentSessionRun, { status: 'completed' }>

export interface AgentAnswerActionStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

const ACTION_KEY_PREFIX = 'obiter.agent-answer-action.v1.'
const EDIT_KEY_PREFIX = 'obiter.agent-answer-edit.v1.'

function actionKey(runId: string) {
  return `${ACTION_KEY_PREFIX}${runId}`
}

function editKey(runId: string) {
  return `${EDIT_KEY_PREFIX}${runId}`
}

function runIdFromKey(key: string) {
  if (key.startsWith(ACTION_KEY_PREFIX))
    return key.slice(ACTION_KEY_PREFIX.length)
  if (key.startsWith(EDIT_KEY_PREFIX)) return key.slice(EDIT_KEY_PREFIX.length)
  return null
}

export function personalAnswerActionStorage(
  store: PersonalStore,
): AgentAnswerActionStorage {
  return {
    getItem(key) {
      const runId = runIdFromKey(key)
      if (runId === null) return null
      const stored = store.answerAction(runId)
      if (!stored) return null
      if (!key.startsWith(ACTION_KEY_PREFIX)) return stored.editText
      if (!stored.action) return null
      return JSON.stringify({ runId, action: stored.action, at: stored.at })
    },
    setItem(key, value) {
      const runId = runIdFromKey(key)
      if (runId === null) return
      if (key.startsWith(EDIT_KEY_PREFIX)) {
        store.saveAnswerEdit(runId, value)
        return
      }
      const parsed = agentSessionAnswerActionSchema.safeParse(JSON.parse(value))
      if (!parsed.success)
        throw new Error('An answer action must name the action it records.')
      store.saveAnswerAction(
        parsed.data.runId,
        parsed.data.action,
        parsed.data.at,
      )
    },
    removeItem(key) {
      const runId = runIdFromKey(key)
      if (runId !== null) store.deleteAnswerAction(runId)
    },
  }
}

export function readAnswerAction(
  storage: AgentAnswerActionStorage | null,
  runId: string,
): AgentSessionAnswerAction | null {
  const raw = storage?.getItem(actionKey(runId))
  if (!raw) return null
  try {
    const parsed = agentSessionAnswerActionSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export function writeAnswerAction(
  storage: AgentAnswerActionStorage | null,
  action: AgentSessionAnswerAction,
) {
  storage?.setItem(
    actionKey(action.runId),
    JSON.stringify(agentSessionAnswerActionSchema.parse(action)),
  )
}

export function readAnswerEdit(
  storage: AgentAnswerActionStorage | null,
  runId: string,
): string | null {
  return storage?.getItem(editKey(runId)) ?? null
}

export function writeAnswerEdit(
  storage: AgentAnswerActionStorage | null,
  runId: string,
  text: string,
) {
  storage?.setItem(editKey(runId), text)
}

export function answerText(run: CompletedRun): string {
  const parts: string[] = []
  for (const block of run.deliverables) {
    if (block.kind === 'prose')
      parts.push(...block.claims.map((claim) => claim.text))
    if (block.kind === 'table')
      for (const row of block.rows)
        parts.push(row.map((claim) => claim.text).join(' | '))
    if (block.kind === 'scope_caveats') parts.push(...block.caveats)
  }
  return parts.join('\n\n')
}

const ACTION_LABELS = {
  accepted: 'Accepted on this device.',
  edited: 'Edited on this device.',
  rejected: 'Rejected on this device.',
} as const

export function AnswerActions({
  run,
  storage,
}: {
  run: CompletedRun
  storage?: AgentAnswerActionStorage | null
}) {
  const store = usePersonalStore()
  const active =
    storage ?? (store.data ? personalAnswerActionStorage(store.data) : null)
  const [chosen, setChosen] = useState<AgentSessionAnswerAction | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const action = chosen ?? readAnswerAction(active, run.id)
  const text = draft ?? readAnswerEdit(active, run.id) ?? answerText(run)

  function record(next: AgentSessionAnswerAction['action']) {
    const value = {
      runId: run.id,
      action: next,
      at: new Date().toISOString(),
    }
    writeAnswerAction(active, value)
    setChosen(value)
  }

  function saveEdit(event: FormEvent) {
    event.preventDefault()
    writeAnswerEdit(active, run.id, text)
    record('edited')
    setEditing(false)
  }

  return (
    <section
      aria-label="Answer actions"
      className="flex flex-col gap-3 border-t border-line pt-3"
    >
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={action?.action === 'accepted'}
          onClick={() => record('accepted')}
        >
          Accept
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={action?.action === 'rejected'}
          onClick={() => setEditing(true)}
        >
          Edit
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={action?.action === 'rejected'}
          onClick={() => record('rejected')}
        >
          Reject
        </Button>
      </div>
      {action ? (
        <p role="status" className="text-caption text-muted">
          {ACTION_LABELS[action.action]}
        </p>
      ) : null}
      {editing ? (
        <form className="flex flex-col gap-2" onSubmit={saveEdit}>
          <label className="flex flex-col gap-1 text-meta text-ink">
            Answer text
            <textarea
              aria-label="Answer text"
              value={text}
              onChange={(event) => setDraft(event.target.value)}
              className="min-h-36 w-full rounded-md border border-line bg-raised p-3 text-ink focus-visible:outline-2 focus-visible:outline-ring"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" variant="secondary">
              Save edit
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setEditing(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      {action?.action === 'edited' && !editing ? (
        <div className="rounded-md bg-fill px-3 py-2">
          <p className="text-caption text-muted">Your edited answer</p>
          <p className="mt-1 whitespace-pre-wrap text-meta text-ink">{text}</p>
        </div>
      ) : null}
    </section>
  )
}
