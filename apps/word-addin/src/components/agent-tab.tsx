import { useState } from 'react'
import { Button } from '@obiter/ui'
import {
  askWordAddinAgent,
  type WordAddinChatTurn,
  type WordAddinProposedEdit,
} from '../api/client'
import type { WordHostAdapter } from '../office/word-adapter'

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  edits: WordAddinProposedEdit[]
}

function collectEdits(result: {
  proposedEdit?: WordAddinProposedEdit | null
  proposedEdits?: WordAddinProposedEdit[]
}): WordAddinProposedEdit[] {
  if (result.proposedEdits && result.proposedEdits.length > 0) {
    return result.proposedEdits
  }
  return result.proposedEdit ? [result.proposedEdit] : []
}

export function AgentTab({
  matterId,
  word,
  onAppliedChange,
}: {
  matterId: string
  word: WordHostAdapter
  onAppliedChange: () => void
}) {
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const [applyingKey, setApplyingKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [appliedKeys, setAppliedKeys] = useState<Record<string, boolean>>({})

  async function handleAsk() {
    const trimmed = prompt.trim()
    if (!matterId || !trimmed) return
    setBusy(true)
    setError(null)
    const history: WordAddinChatTurn[] = messages.map((item) => ({
      role: item.role,
      text: item.text,
    }))
    const userMessage: ChatMessage = {
      id: `msg_u_${messages.length + 1}`,
      role: 'user',
      text: trimmed,
      edits: [],
    }
    setMessages((prev) => [...prev, userMessage])
    setPrompt('')

    try {
      const selection = word.isAvailable()
        ? (await word.readSelection()).text
        : ''
      const result = await askWordAddinAgent({
        matterId,
        prompt: trimmed,
        selectionText: selection,
        history,
      })
      setMessages((prev) => [
        ...prev,
        {
          id: `msg_a_${prev.length + 1}`,
          role: 'assistant',
          text: result.reply,
          edits: collectEdits(result),
        },
      ])
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not reach Obiter Agent.',
      )
    } finally {
      setBusy(false)
    }
  }

  async function applySingleEdit(editKey: string, edit: WordAddinProposedEdit) {
    setApplyingKey(editKey)
    setError(null)
    try {
      await word.applyTrackedChange({
        searchText: edit.searchText,
        replacementText: edit.replacementText,
        replacementOoxml: edit.replacementOoxml,
        comment: edit.rationale,
      })
      setAppliedKeys((prev) => ({ ...prev, [editKey]: true }))
      onAppliedChange()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not apply tracked change in Word.',
      )
    } finally {
      setApplyingKey(null)
    }
  }

  async function applyAllEdits(
    messageId: string,
    edits: WordAddinProposedEdit[],
  ) {
    setApplyingKey(`all:${messageId}`)
    setError(null)
    try {
      for (let index = 0; index < edits.length; index += 1) {
        const edit = edits[index]
        const key = `${messageId}:${index}`
        if (!edit || appliedKeys[key]) continue
        await word.applyTrackedChange({
          searchText: edit.searchText,
          replacementText: edit.replacementText,
          replacementOoxml: edit.replacementOoxml,
          comment: edit.rationale,
        })
        setAppliedKeys((prev) => ({ ...prev, [key]: true }))
      }
      onAppliedChange()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not apply all tracked changes in Word.',
      )
    } finally {
      setApplyingKey(null)
    }
  }

  return (
    <section className="flex flex-col gap-3" aria-label="Agent">
      <label className="flex flex-col gap-1 text-caption text-subtle">
        <span>Ask Obiter Agent about the selected clause</span>
        <textarea
          rows={3}
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="e.g. Tighten the indemnity cap to 12 months' fees and add a carve-out for fraud."
          className="rounded-md border border-hairline bg-surface p-2 text-meta text-ink"
        />
      </label>

      <Button
        size="sm"
        variant="primary"
        disabled={busy || !matterId || prompt.trim().length === 0}
        onClick={() => void handleAsk()}
      >
        {busy ? 'Drafting suggestion…' : 'Ask Agent'}
      </Button>

      {error ? (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      ) : null}

      <div className="flex flex-col gap-2.5">
        {messages.map((message) => (
          <div
            key={message.id}
            className={
              message.role === 'user'
                ? 'rounded-lg border border-hairline bg-canvas p-2.5 text-meta text-subtle'
                : 'flex flex-col gap-2.5 rounded-lg border border-hairline bg-surface p-3'
            }
          >
            <p className="text-meta text-ink">{message.text}</p>

            {message.edits.length > 1 ? (
              <Button
                size="sm"
                variant="primary"
                disabled={applyingKey !== null || !word.isAvailable()}
                onClick={() => void applyAllEdits(message.id, message.edits)}
              >
                {applyingKey === `all:${message.id}`
                  ? 'Applying all…'
                  : `Apply all (${message.edits.length}) as tracked changes`}
              </Button>
            ) : null}

            {message.edits.map((edit, index) => {
              const editKey = `${message.id}:${index}`
              const applied = Boolean(appliedKeys[editKey])
              return (
                <div
                  key={editKey}
                  className="flex flex-col gap-2 rounded-md border border-hairline bg-canvas p-2.5"
                >
                  <p className="text-caption font-medium text-subtle">
                    Proposed redline {message.edits.length > 1 ? index + 1 : ''}
                  </p>
                  <p className="text-caption text-danger line-through">
                    {edit.searchText}
                  </p>
                  <p className="text-caption text-ink">
                    {edit.replacementText}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={
                        applied || applyingKey !== null || !word.isAvailable()
                      }
                      onClick={() => void applySingleEdit(editKey, edit)}
                    >
                      {applied
                        ? 'Applied'
                        : applyingKey === editKey
                          ? 'Applying…'
                          : 'Apply as tracked change'}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!word.isAvailable()}
                      onClick={() => void word.selectText(edit.searchText)}
                    >
                      Jump to clause
                    </Button>
                  </div>
                  {applied ? (
                    <p className="text-caption text-success">
                      Applied as a native Word tracked change.
                    </p>
                  ) : null}
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </section>
  )
}
