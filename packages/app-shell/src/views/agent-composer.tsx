import {
  AGENT_GOAL_MAX_LENGTH,
  type AgentSessionDetailResponse,
  type AgentSession,
  type AgentThinkingLevel,
  type MeResponse,
} from '@obiter/contracts'
import { useContext, useEffect, useId, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { cn } from '@obiter/ui'
import { ArrowRight, CircleNotch, Lock, ShieldCheck } from '@obiter/ui/icons'
import { agentModelsQueryOptions } from '../agent-models'
import { AgentPanelContext } from '../agent-panel-toggle'
import { currentUserQueryOptions } from '../current-user'
import { matterQueryOptions, mattersKeys, type MatterRecord } from '../matters'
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
  onSent,
  showStarters = false,
}: {
  sessionId?: string
  session?: AgentSession
  matterId: string | null
  live?: boolean
  onSent: (id: string) => void
  showStarters?: boolean
}) {
  const id = useId()
  const agentPanel = useContext(AgentPanelContext)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const [text, setText] = useState('')
  const [safeEgress, setSafeEgress] = useState(true)
  const resolvedMatterId = session ? session.matterId : matterId
  const inMatter = resolvedMatterId !== null
  const catalogue = useQuery(agentModelsQueryOptions())
  const me = useQuery({ ...currentUserQueryOptions(), enabled: inMatter })
  const matter = useQuery({
    ...matterQueryOptions(resolvedMatterId ?? ''),
    enabled: inMatter,
  })
  const safeEgressPolicyPending = inMatter && (me.isPending || matter.isPending)
  const safeEgressOrganisation =
    inMatter &&
    me.data?.organisation != null &&
    matter.data?.organisationId === me.data.organisation.id
      ? me.data.organisation
      : null
  const safeEgressRequired = safeEgressOrganisation?.requireSafeEgress === true
  const safeEgressKnownFalse =
    safeEgressOrganisation?.requireSafeEgress === false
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
    safeEgress?: boolean
    createKey: string
    turnKey: string
    turnSent: boolean
    sessionId?: string
  } | null>(null)
  const client = useQueryClient()
  function safeEgressForRequest() {
    if (!inMatter) return undefined
    const meState = client.getQueryState<MeResponse>(
      currentUserQueryOptions().queryKey,
    )
    const matterState = client.getQueryState<MatterRecord>(
      mattersKeys.detail(resolvedMatterId ?? ''),
    )
    const pending =
      !meState ||
      meState.status === 'pending' ||
      !matterState ||
      matterState.status === 'pending'
    if (pending) return true
    const organisation = meState.data?.organisation ?? null
    const known =
      organisation !== null &&
      matterState.data?.organisationId === organisation.id
    if (known && organisation.requireSafeEgress === true) return true
    return safeEgress
  }
  const send = useMutation({
    mutationFn: async () => {
      const message = text.trim()
      const requestedSafeEgress = safeEgressForRequest()
      if (!submission.current || submission.current.text !== message) {
        submission.current = {
          text: message,
          choice,
          safeEgress: requestedSafeEgress,
          createKey: crypto.randomUUID(),
          turnKey: crypto.randomUUID(),
          turnSent: false,
          sessionId,
        }
      }
      const pending = submission.current
      if (pending.safeEgress !== requestedSafeEgress) {
        pending.safeEgress = requestedSafeEgress
        if (!pending.turnSent) pending.turnKey = crypto.randomUUID()
      }
      if (!pending.sessionId)
        pending.sessionId = (
          await createSession(
            resolvedMatterId,
            pending.text,
            pending.createKey,
            pending.choice,
          )
        ).id
      const currentSafeEgress = safeEgressForRequest()
      if (pending.safeEgress !== currentSafeEgress) {
        pending.safeEgress = currentSafeEgress
        if (!pending.turnSent) pending.turnKey = crypto.randomUUID()
      }
      pending.turnSent = true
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
    onError: (error) => {
      const idempotencyConflict =
        error instanceof ApiError && error.code === 'idempotency_conflict'
      const failedSessionId = idempotencyConflict
        ? (submission.current?.sessionId ?? sessionId)
        : sessionId
      if (failedSessionId)
        void client.invalidateQueries({
          queryKey: sessionKeys.detail(failedSessionId),
        })
      if (!idempotencyConflict) return
      void client.invalidateQueries({ queryKey: sessionKeys.lists })
      setText('')
      submission.current = null
      if (failedSessionId && !sessionId) onSent(failedSessionId)
    },
  })
  const disabled = live || send.isPending
  const unavailable = catalogue.isPending || !model
  const safeEgressOn =
    inMatter && (safeEgressRequired || safeEgressPolicyPending || safeEgress)
  const safeControlDisabled =
    disabled || safeEgressRequired || safeEgressPolicyPending
  const safeControlInert = disabled || safeEgressPolicyPending
  const descriptionId = `${id}-safe`
  const describedBy = live ? `${id}-reason ${descriptionId}` : descriptionId
  const safeDescription = !inMatter
    ? 'Your message is sent to the model as written.'
    : safeEgressRequired
      ? 'Required by your organisation. Hides this matter\'s name, client reference and document names when it recognises them, but misspellings, nicknames, initials, parts of a document\'s name and general names like "Lease" may still be sent.'
      : safeEgressOn
        ? 'Hides this matter\'s name, client reference and document names when it recognises them. Misspellings, nicknames, initials, parts of a document\'s name and general names like "Lease" may still be sent.'
        : safeEgressKnownFalse
          ? 'What you type is sent to the model as written.'
          : "Safe is off. Your organisation's settings may still hide some names."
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
            inMatter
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
          aria-describedby={describedBy}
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
                compact={inMatter}
                onChange={(model, thinking) => {
                  setSelection({ model, thinking })
                  submission.current = null
                }}
              />
              {inMatter ? (
                <button
                  type="button"
                  aria-pressed={safeEgressOn}
                  aria-disabled={safeControlDisabled || undefined}
                  aria-describedby={descriptionId}
                  disabled={safeControlInert}
                  onClick={() => {
                    if (safeEgressRequired || safeEgressPolicyPending) return
                    setSafeEgress((current) => !current)
                    submission.current = null
                  }}
                  className={cn(
                    'inline-flex h-6 shrink-0 items-center gap-1 rounded-pill border px-2 text-caption transition-colors disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-ring',
                    safeEgressRequired && 'cursor-not-allowed',
                    safeEgressOn
                      ? 'border-brand/30 bg-brand-soft text-ink hover:bg-brand-soft/80'
                      : 'border-line text-muted hover:bg-hover hover:text-ink',
                  )}
                >
                  <ShieldCheck size={12} aria-hidden className="shrink-0" />
                  <span>{safeEgressOn ? 'Safe' : 'Safe off'}</span>
                  {safeEgressRequired ? (
                    <Lock size={10} aria-hidden className="shrink-0" />
                  ) : null}
                </button>
              ) : null}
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
                className={inMatter ? 'sr-only' : 'text-caption text-muted'}
              >
                Wait for the current answer before sending another message.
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
        <p id={descriptionId} className="text-caption text-muted">
          {safeDescription}
        </p>
        {send.error ? (
          <p role="alert" className="text-meta text-danger">
            {send.error instanceof ApiError &&
            send.error.code === 'idempotency_conflict'
              ? 'Your first message was already received.'
              : send.error instanceof ApiError &&
                  (send.error.code === 'agent_session_busy' ||
                    send.error.status === 409)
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
