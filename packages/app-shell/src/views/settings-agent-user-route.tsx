import { useState, type FormEvent } from 'react'
import {
  AGENT_SESSION_PROVIDERS,
  OLLAMA_DEFAULT_BASE_URL,
  OLLAMA_PRESET_MODELS,
  userAgentModelSettingsUpdateSchema,
  type AgentSessionProvider,
  type UserAgentModelSettings,
} from '@obiter/contracts'
import { Badge, Button, Input, Select, cn } from '@obiter/ui'
import {
  useUpdateUserAgentModelSettings,
  useUserAgentModelSettings,
} from '../agent-runs'
import { ErrorNotice, SectionHeading } from './settings-fields'

const PROVIDER_OPTIONS = Object.entries(AGENT_SESSION_PROVIDERS).map(
  ([value, provider]) => ({ value, label: provider.label }),
)

function isProvider(value: string | null): value is AgentSessionProvider {
  return value !== null && value in AGENT_SESSION_PROVIDERS
}

type FieldErrors = Partial<Record<'model' | 'baseUrl' | 'key', string>>

function UserRouteForm({
  settings,
  onDone,
}: {
  settings: UserAgentModelSettings
  onDone?: () => void
}) {
  const save = useUpdateUserAgentModelSettings()
  const [provider, setProvider] = useState(settings.provider)
  const [model, setModel] = useState(settings.model)
  const [baseUrl, setBaseUrl] = useState(settings.baseUrl ?? '')
  const [key, setKey] = useState('')
  const [replacing, setReplacing] = useState(!settings.keyConfigured)
  const [errors, setErrors] = useState<FieldErrors>({})

  const isOllama = provider === 'ollama'

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = userAgentModelSettingsUpdateSchema.safeParse({
      provider,
      model: model.trim(),
      baseUrl: isOllama
        ? baseUrl.trim() || OLLAMA_DEFAULT_BASE_URL
        : baseUrl.trim() || null,
      ...(key ? { key: { action: 'replace', value: key } } : {}),
    })
    if (!parsed.success) {
      const next: FieldErrors = {}
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] === 'key' ? 'key' : issue.path[0]
        if (field === 'model' || field === 'baseUrl' || field === 'key')
          next[field] ??= issue.message
      }
      setErrors(next)
      return
    }
    setErrors({})
    save.mutate(parsed.data, { onSuccess: () => onDone?.() })
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
      <Select
        label="Provider"
        options={PROVIDER_OPTIONS}
        value={provider}
        onValueChange={(value) => {
          if (isProvider(value)) {
            setProvider(value)
            if (value === 'ollama' && !baseUrl.trim())
              setBaseUrl(OLLAMA_DEFAULT_BASE_URL)
          }
        }}
        disabled={save.isPending}
      />
      {isOllama ? (
        <div className="flex flex-col gap-1.5 rounded-md border border-line bg-surface-subtle p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-meta font-medium text-ink">Local Ollama</span>
            <Badge tone="success">Zero egress · Local</Badge>
          </div>
          <p className="text-caption text-muted">
            Matter text never leaves your machine or private network when using
            local Ollama. No API key is required.
          </p>
        </div>
      ) : null}
      {isOllama ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-caption text-muted">Quick presets</span>
          <div className="flex flex-wrap gap-1.5">
            {OLLAMA_PRESET_MODELS.map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={save.isPending}
                onClick={() => setModel(preset)}
                className={cn(
                  'rounded-pill border px-2.5 py-1 text-caption transition-colors disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-ring',
                  model.trim() === preset
                    ? 'border-brand/40 bg-brand-soft text-ink'
                    : 'border-line text-muted hover:bg-hover hover:text-ink',
                )}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <Input
        label="Model"
        value={model}
        autoComplete="off"
        spellCheck={false}
        placeholder={AGENT_SESSION_PROVIDERS[provider].modelIdExample}
        error={errors.model}
        helperText={
          errors.model
            ? undefined
            : `The provider's model id, for example ${AGENT_SESSION_PROVIDERS[provider].modelIdExample}.`
        }
        onChange={(event) => setModel(event.target.value)}
      />
      <Input
        label={isOllama ? 'Base URL' : 'Base URL (optional)'}
        value={baseUrl}
        autoComplete="off"
        spellCheck={false}
        placeholder={
          isOllama ? OLLAMA_DEFAULT_BASE_URL : 'https://models.example/v1'
        }
        error={errors.baseUrl}
        helperText={
          errors.baseUrl
            ? undefined
            : isOllama
              ? `Local or private network Ollama endpoint (HTTP or HTTPS). Defaults to ${OLLAMA_DEFAULT_BASE_URL}.`
              : 'For an OpenAI-compatible provider that needs its own endpoint.'
        }
        onChange={(event) => setBaseUrl(event.target.value)}
      />
      <p className="text-meta text-ink">
        {settings.keyConfigured
          ? 'Key set'
          : isOllama
            ? 'No API key required'
            : 'Key not set'}
      </p>
      {replacing ? (
        <Input
          label={
            isOllama
              ? settings.keyConfigured
                ? 'New bearer token (optional)'
                : 'Bearer token (optional)'
              : settings.keyConfigured
                ? 'New API key'
                : 'API key'
          }
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={key}
          error={errors.key}
          helperText={
            errors.key
              ? undefined
              : isOllama
                ? 'Optional. Only set a bearer token if Ollama is behind a private reverse proxy.'
                : 'Stored encrypted and never shown again.'
          }
          onChange={(event) => setKey(event.target.value)}
        />
      ) : (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="self-start"
          disabled={save.isPending}
          onClick={() => setReplacing(true)}
        >
          Replace key
        </Button>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" loading={save.isPending}>
          Save route
        </Button>
        {settings.keyConfigured && replacing ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={save.isPending}
            onClick={() => {
              setReplacing(false)
              setKey('')
            }}
          >
            Keep current key
          </Button>
        ) : null}
        {onDone ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={save.isPending}
            onClick={onDone}
          >
            Cancel
          </Button>
        ) : null}
      </div>
      {save.error ? <ErrorNotice message={save.error.message} /> : null}
    </form>
  )
}

export function UserAgentModelSection({ active }: { active: boolean }) {
  const settings = useUserAgentModelSettings()
  const [editing, setEditing] = useState(false)
  const isOllama = settings.data?.provider === 'ollama'
  const configured = Boolean(
    settings.data && (settings.data.keyConfigured || isOllama),
  )

  return (
    <section
      hidden={!active}
      aria-label="Your model route"
      className="flex flex-col gap-4"
    >
      <SectionHeading
        id="settings-agent-user-route-heading"
        level="h3"
        title="Your model route"
        description="Connect your own model account for agent turns, if your organisation allows it."
      />
      {settings.isPending ? (
        <p className="text-meta text-muted">Loading your model route…</p>
      ) : settings.error ? (
        <ErrorNotice message={settings.error.message} />
      ) : settings.data ? (
        editing || !configured ? (
          <UserRouteForm
            settings={settings.data}
            onDone={configured ? () => setEditing(false) : undefined}
          />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-item text-ink">
                  {settings.data.model}
                </span>
                {isOllama ? (
                  <Badge tone="success">Zero egress · Local</Badge>
                ) : null}
              </div>
              <div className="text-caption text-muted">
                {`${AGENT_SESSION_PROVIDERS[settings.data.provider].label} · ${settings.data.keyConfigured ? 'Key set' : isOllama ? 'No API key required' : 'Key not set'}`}
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setEditing(true)}
            >
              Edit
            </Button>
          </div>
        )
      ) : null}
    </section>
  )
}
