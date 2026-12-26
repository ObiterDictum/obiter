import {
  AGENT_GOAL_MAX_LENGTH,
  type AgentSessionDetailResponse,
  type AgentSession,
  type AgentThinkingLevel,
} from '@obiter/contracts'
import { useContext, useEffect, useId, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { cn } from '@obiter/ui'
import { ArrowRight, CircleNotch, ShieldCheck } from '@obiter/ui/icons'
import { agentModelsQueryOptions } from '../agent-models'
import { AgentPanelContext } from '../agent-panel-toggle'
import { AgentModelControls } from './agent-model-controls'
import { ApiError } from '../api'
import { createSession, postTurn, sessionKeys } from '../agent-sessions'

const starters = [
  'What are the elements of negligence?',
  'Explain the test for judicial review.',
  'When can a contract be frustrated?',
]

export function AgentComposer({
  sessionId,
  session,
  matterId,
  live = false,
  waitingForApproval = false,
  onSent,
  showStarters = false,
}: {
  sessionId?: string
  session?: AgentSession
  matterId: string | null
  live?: boolean
  waitingForApproval?: boolean
  onSent: (id: string) => void
  showStarters?: boolean
}) {
  const id = useId()
  const agentPanel = useContext(AgentPanelContext)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const [text, setText] = useState('')
  const [safeEgress, setSafeEgress] = useState(true)
  const catalogue = useQuery(agentModelsQueryOptions())
  const [selection, setSelection] = useState<{
    model: string
    thinking: AgentThinkingLevel
  } | null>(null)
  const models = catalogue.data?.models ?? []
  const model =
    models.find(
      (item) =>
        item.id ===
        (selection?.model ?? session?.model ?? catalogue.data?.default),
    ) ?? models[0]
  const preferredThinking =
    selection?.thinking ?? session?.thinking ?? catalogue.data?.defaultThinking
  const thinking =
    model &&
    preferredThinking &&
    model.thinkingLevels.includes(preferredThinking)
      ? preferredThinking
      : (model?.defaultThinking ?? 'off')
  const choice = model ? { model: model.id, thinking } : undefined
  const submission = useRef<{
    text: string
    choice: typeof choice
    safeEgress: boolean
    createKey: string
    turnKey: string
    sessionId?: string
  } | null>(null)
  const client = useQueryClient()
  const send = useMutation({
    mutationFn: async () => {
      const message = text.trim()
      if (!submission.current || submission.current.text !== message) {
        submission.current = {
          text: message,
          choice,
          safeEgress,
          createKey: crypto.randomUUID(),
          turnKey: crypto.randomUUID(),
          sessionId,
        }
      }
      const pending = submission.current
      if (!pending.sessionId)
        pending.sessionId = (
          await createSession(
            matterId,
            pending.text,
            pending.createKey,
            pending.choice,
          )
        ).id
      const { run } = await postTurn(
        pending.sessionId,
        pending.text,
        pending.turnKey,
        pending.choice,
        pending.safeEgress,
      )
      return { id: pending.sessionId, run }
    },
    onSuccess: ({ id: nextId, run }) => {
      client.setQueryData<AgentSessionDetailResponse>(
        sessionKeys.detail(nextId),
        (previous) =>
          previous
            ? {
                session: { ...previous.session, activeRunId: run.id },
                runs: [
                  ...previous.runs.filter((item) => item.id !== run.id),
                  run,
                ],
              }
            : previous,
      )
      setText('')
      submission.current = null
      void client.invalidateQueries({ queryKey: sessionKeys.lists })
      void client.invalidateQueries({ queryKey: sessionKeys.detail(nextId) })
      onSent(nextId)
    },
    onError: () => {
      if (sessionId)
        void client.invalidateQueries({
          queryKey: sessionKeys.detail(sessionId),
        })
    },
  })
  const disabled = live || send.isPending
  const unavailable = catalogue.isPending || !model
  const pendingPrompt = agentPanel?.pendingPrompt ?? null
  const consumePendingPrompt = agentPanel?.consumePendingPrompt
  useEffect(() => {
    if (!pendingPrompt) return
    setText(pendingPrompt.text)
    submission.current = null
    consumePendingPrompt?.(pendingPrompt.id)
    const node = textareaRef.current
    if (node) {
      node.focus()
      node.setSelectionRange(
        pendingPrompt.text.length,
        pendingPrompt.text.length,
      )
    }
  }, [pendingPrompt, consumePendingPrompt])
  function submit() {
    if (!disabled && !unavailable && text.trim()) send.mutate()
  }
  return (
    <div className="flex flex-col gap-3">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
        className="flex flex-col gap-2 rounded-xl border border-line bg-raised p-3 focus-within:ring-1 focus-within:ring-ring"
      >
        <label htmlFor={id} className="sr-only">
          Message
        </label>
        <textarea
          id={id}
          rows={1}
          placeholder={
            matterId
              ? 'Ask about this matter…'
              : 'Ask about case law or legislation…'
          }
          ref={(node) => {
            textareaRef.current = node
            if (node) {
              node.style.height = 'auto'
              node.style.height = `${Math.min(node.scrollHeight, 192)}px`
            }
          }}
          maxLength={AGENT_GOAL_MAX_LENGTH}
          value={text}
          disabled={disabled}
          aria-describedby={live ? `${id}-reason` : undefined}
          onChange={(event) => {
            setText(event.target.value)
            send.reset()
          }}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault()
              submit()
            }
          }}
          className="max-h-48 min-h-8 w-full resize-none border-0 bg-transparent py-1 text-body text-ink outline-none"
        />
        <div className="flex items-center justify-between gap-3">
          {model ? (
            <div className="flex min-w-0 items-center gap-1.5">
              <AgentModelControls
                models={models}
                model={model}
                thinking={thinking}
                disabled={disabled}
                compact={matterId !== null}
                onChange={(model, thinking) => {
                  setSelection({ model, thinking })
                  submission.current = null
                }}
              />
              <button
                type="button"
                aria-pressed={safeEgress}
                disabled={disabled}
                title={
                  safeEgress
                    ? 'Safe mode on: replaces names, organisations, addresses, contacts and IDs locally before sending to the model.'
                    : 'Safe mode off: sends text directly to the selected model without local anonymisation.'
                }
                onClick={() => {
                  setSafeEgress((current) => !current)
                  submission.current = null
                }}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1 rounded-pill border transition-colors disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-ring',
                  matterId !== null
                    ? 'h-6 px-2 text-caption'
                    : 'h-7 px-2.5 text-meta',
                  safeEgress
                    ? 'border-brand/30 bg-brand-soft text-brand hover:bg-brand-soft/80'
                    : 'border-line text-muted hover:bg-hover hover:text-ink',
                )}
              >
                <ShieldCheck size={12} aria-hidden className="shrink-0" />
                <span>{safeEgress ? 'Safe' : 'Safe off'}</span>
              </button>
            </div>
          ) : (
            <p className="text-caption text-muted">
              {catalogue.isPending
                ? 'Loading models…'
                : catalogue.error
                  ? catalogue.error.message
                  : 'Set up a model and API key in Settings → Agent.'}
            </p>
          )}
          <div className="flex items-center gap-2">
            {live ? (
              <p
                id={`${id}-reason`}
                className={
                  matterId !== null ? 'sr-only' : 'text-caption text-muted'
                }
              >
                {waitingForApproval
                  ? 'Approve or decline the proposal to continue.'
                  : 'Wait for the current answer before sending another message.'}
              </p>
            ) : null}
            <button
              type="submit"
              aria-label="Send"
              disabled={disabled || unavailable || !text.trim()}
              className="grid size-8 shrink-0 place-items-center rounded-full bg-ink text-surface disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-ring"
            >
              {disabled ? (
                <CircleNotch
                  size={16}
                  aria-hidden
                  className="motion-safe:animate-spin"
                />
              ) : (
                <ArrowRight size={16} aria-hidden className="-rotate-90" />
              )}
            </button>
          </div>
        </div>
        {send.error ? (
          <p role="alert" className="text-meta text-danger">
            {send.error instanceof ApiError && send.error.status === 409
              ? 'An answer is already in progress. Wait for it to finish, then try again.'
              : send.error.message}
          </p>
        ) : null}
      </form>
      {showStarters ? (
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {starters.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => setText(prompt)}
              className="whitespace-nowrap rounded-full border border-line px-2.5 py-1 text-caption text-muted hover:bg-hover hover:text-ink"
            >
              {prompt}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
