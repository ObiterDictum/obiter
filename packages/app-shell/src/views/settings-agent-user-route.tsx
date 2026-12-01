import { useState, type FormEvent } from 'react'
import {
  AGENT_SESSION_PROVIDERS,
  userAgentModelSettingsUpdateSchema,
  type AgentSessionProvider,
  type UserAgentModelSettings,
} from '@obiter/contracts'
import { Button, Input, Select } from '@obiter/ui'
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

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = userAgentModelSettingsUpdateSchema.safeParse({
      provider,
      model: model.trim(),
      baseUrl: baseUrl.trim() || null,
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
          if (isProvider(value)) setProvider(value)
        }}
        disabled={save.isPending}
      />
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
        label="Base URL (optional)"
        value={baseUrl}
        autoComplete="off"
        spellCheck={false}
        placeholder="https://models.example/v1"
        error={errors.baseUrl}
        helperText={
          errors.baseUrl
            ? undefined
            : 'For an OpenAI-compatible provider that needs its own endpoint.'
        }
        onChange={(event) => setBaseUrl(event.target.value)}
      />
      <p className="text-meta text-ink">
        {settings.keyConfigured ? 'Key set' : 'Key not set'}
      </p>
      {replacing ? (
        <Input
          label={settings.keyConfigured ? 'New API key' : 'API key'}
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={key}
          error={errors.key}
          helperText={
            errors.key ? undefined : 'Stored encrypted and never shown again.'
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
  const configured = settings.data?.keyConfigured ?? false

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
        editing || !settings.data.keyConfigured ? (
          <UserRouteForm
            settings={settings.data}
            onDone={configured ? () => setEditing(false) : undefined}
          />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <div className="text-item text-ink">{settings.data.model}</div>
              <div className="text-caption text-muted">
                {`${AGENT_SESSION_PROVIDERS[settings.data.provider].label} · ${settings.data.keyConfigured ? 'Key set' : 'Key not set'}`}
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
