import { useState } from 'react'
import { Button } from '@obiter/ui'
import { askWordAddinAgent, type WordAddinAgentSuggestion } from '../api/client'
import type { WordHostAdapter } from '../office/word-adapter'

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
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [suggestion, setSuggestion] = useState<WordAddinAgentSuggestion | null>(
    null,
  )
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null)

  async function handleAsk() {
    if (!matterId || !prompt.trim()) return
    setBusy(true)
    setError(null)
    setAppliedNotice(null)
    try {
      const selection = word.isAvailable()
        ? (await word.readSelection()).text
        : ''
      const result = await askWordAddinAgent({
        matterId,
        prompt: prompt.trim(),
        selectionText: selection,
      })
      setSuggestion(result)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not reach Obiter Agent.',
      )
    } finally {
      setBusy(false)
    }
  }

  async function handleApplyTrackedChange() {
    if (!suggestion?.proposedEdit) return
    setApplying(true)
    setError(null)
    try {
      await word.applyTrackedChange({
        searchText: suggestion.proposedEdit.searchText,
        replacementText: suggestion.proposedEdit.replacementText,
        comment: suggestion.proposedEdit.rationale,
      })
      setAppliedNotice('Applied as a native Word tracked change.')
      onAppliedChange()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not apply tracked change in Word.',
      )
    } finally {
      setApplying(false)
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

      {suggestion ? (
        <div className="flex flex-col gap-2.5 rounded-lg border border-hairline bg-surface p-3">
          <p className="text-meta text-ink">{suggestion.reply}</p>
          {suggestion.proposedEdit ? (
            <div className="flex flex-col gap-2 rounded-md border border-hairline bg-canvas p-2.5">
              <p className="text-caption font-medium text-subtle">
                Proposed redline
              </p>
              <p className="text-caption text-danger line-through">
                {suggestion.proposedEdit.searchText}
              </p>
              <p className="text-caption text-ink">
                {suggestion.proposedEdit.replacementText}
              </p>
              <Button
                size="sm"
                variant="secondary"
                disabled={applying || !word.isAvailable()}
                onClick={() => void handleApplyTrackedChange()}
              >
                {applying ? 'Applying…' : 'Apply as tracked change'}
              </Button>
            </div>
          ) : null}
          {appliedNotice ? (
            <p className="text-caption text-success">{appliedNotice}</p>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
