import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  AGENT_PROVIDERS,
  OLLAMA_DEFAULT_BASE_URL,
  OLLAMA_PRESET_MODELS,
  agentProviderSchema,
  organisationAgentSettingsUpdateSchema,
  type AgentProvider,
  type OrganisationAgentSettings,
  type AgentThinkingLevel,
} from '@obiter/contracts'
import { Badge, Button, Input, Select, cn } from '@obiter/ui'
import {
  agentModelsQueryOptions,
  offersThinking,
  thinkingForModel,
} from '../agent-models'
import { useUpdateOrganisationAgentSettings } from '../agent-runs'
import { formatDate } from '../format'
import { SegmentedControl } from '../segmented-control'
import { ErrorNotice } from './settings-fields'
import { ThinkingChoice } from './agent-thinking-choice'

const PROVIDER_OPTIONS = agentProviderSchema.options.map((value) => ({
  value,
  label: AGENT_PROVIDERS[value].label,
}))

type FieldErrors = Partial<
  Record<'modelId' | 'snapshot' | 'baseUrl' | 'key', string>
>

export function AgentModelForm({
  organisationId,
  settings,
  onDone,
}: {
  organisationId: string
  settings: OrganisationAgentSettings
  onDone?: () => void
}) {
  const save = useUpdateOrganisationAgentSettings(organisationId)
  const remove = useUpdateOrganisationAgentSettings(organisationId)
  const [provider, setProvider] = useState<AgentProvider>(
    settings.model?.provider ?? 'anthropic',
  )
  const catalogue = useQuery(agentModelsQueryOptions())
  const [thinking, setThinking] = useState<AgentThinkingLevel>(
    settings.thinking ?? 'off',
  )
  const [modelId, setModelId] = useState(settings.model?.modelId ?? '')
  const [snapshot, setSnapshot] = useState(settings.model?.snapshot ?? '')
  const [baseUrl, setBaseUrl] = useState(settings.model?.baseUrl ?? '')
  const [key, setKey] = useState('')
  const [replacing, setReplacing] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const providerMeta = AGENT_PROVIDERS[provider]
  const selectedModel =
    provider === 'anthropic'
      ? catalogue.data?.models?.find((model) => model.id === modelId)
      : undefined
  const stored =
    settings.keyLastFour && settings.keySetAt
      ? { lastFour: settings.keyLastFour, setAt: settings.keySetAt }
      : null
  const busy = save.isPending || remove.isPending

  function chooseProvider(next: AgentProvider) {
    setProvider(next)
    if (next !== 'anthropic') setThinking('off')
    if (next === 'ollama' && !baseUrl.trim())
      setBaseUrl(OLLAMA_DEFAULT_BASE_URL)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = organisationAgentSettingsUpdateSchema.safeParse({
      thinking: provider === 'anthropic' ? thinking : 'off',
      model: {
        provider,
        modelId,
        snapshot: snapshot.trim() || null,
        baseUrl:
          provider === 'openai_compatible'
            ? baseUrl.trim() || null
            : provider === 'ollama'
              ? baseUrl.trim() || OLLAMA_DEFAULT_BASE_URL
              : null,
      },
      ...(key ? { key: { action: 'replace', value: key } } : {}),
    })
    if (!parsed.success) {
      const next: FieldErrors = {}
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] === 'key' ? 'key' : issue.path[1]
        if (
          field === 'modelId' ||
          field === 'snapshot' ||
          field === 'baseUrl' ||
          field === 'key'
        )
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
      <div className="flex flex-col gap-2">
        <span className="text-meta text-ink">Provider</span>
        <SegmentedControl
          label="Provider"
          options={PROVIDER_OPTIONS}
          value={provider}
          onChange={chooseProvider}
          disabled={busy}
          className="flex-wrap"
        />
      </div>
      {provider === 'ollama' ? (
        <div
          data-testid="ollama-zero-egress-notice"
          className="flex flex-col gap-1.5 rounded-md border border-line bg-surface-subtle p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-meta font-medium text-ink">Local Ollama</span>
            <Badge tone="success">Zero egress · Local</Badge>
          </div>
          <p className="text-caption text-muted">
            Matter text never leaves your machine or private network when
            running Ollama locally. No API key is required.
          </p>
        </div>
      ) : null}
      {provider === 'openai_compatible' || provider === 'ollama' ? (
        <Input
          label="Base URL"
          value={baseUrl}
          autoComplete="off"
          spellCheck={false}
          placeholder={
            provider === 'ollama'
              ? OLLAMA_DEFAULT_BASE_URL
              : 'https://api.example.com/v1'
          }
          error={errors.baseUrl}
          helperText={
            errors.baseUrl
              ? undefined
              : provider === 'ollama'
                ? `Local or private network Ollama endpoint (HTTP or HTTPS). Defaults to ${OLLAMA_DEFAULT_BASE_URL}.`
                : 'The HTTPS endpoint for your OpenAI-compatible provider.'
          }
          onChange={(event) => setBaseUrl(event.target.value)}
        />
      ) : null}
      {provider === 'ollama' ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-caption text-muted">Quick presets</span>
          <div className="flex flex-wrap gap-1.5">
            {OLLAMA_PRESET_MODELS.map((preset) => {
              const active = modelId.trim() === preset
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setModelId(preset)
                    setSnapshot('')
                  }}
                  className={cn(
                    'rounded-pill border px-2.5 py-1 text-caption transition-colors disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-ring',
                    active
                      ? 'border-brand/40 bg-brand-soft text-ink'
                      : 'border-line text-muted hover:bg-hover hover:text-ink',
                  )}
                >
                  {preset}
                </button>
              )
            })}
          </div>
        </div>
      ) : null}
      {provider === 'anthropic' && catalogue.data?.models?.length ? (
        <Select
          label="Suggested model"
          value={modelId}
          options={catalogue.data.models.map((model) => ({
            value: model.id,
            label: model.label,
          }))}
          onValueChange={(value) => {
            const model = catalogue.data.models.find(
              (model) => model.id === value,
            )
            if (model) {
              setModelId(model.id)
              setSnapshot('')
              setThinking(thinkingForModel(model, thinking))
            }
          }}
          disabled={busy}
        />
      ) : null}
      <Input
        label={`${providerMeta.label} model id`}
        value={modelId}
        autoComplete="off"
        spellCheck={false}
        placeholder={providerMeta.modelIdExample}
        error={errors.modelId}
        helperText={
          errors.modelId
            ? undefined
            : `The ${providerMeta.label} model id, for example ${providerMeta.modelIdExample}.`
        }
        onChange={(event) => {
          const value = event.target.value
          setModelId(value)
          const model =
            provider === 'anthropic'
              ? catalogue.data?.models?.find((item) => item.id === value)
              : undefined
          setThinking(model ? thinkingForModel(model, thinking) : 'off')
        }}
      />
      <Input
        label="Snapshot (optional)"
        value={snapshot}
        autoComplete="off"
        spellCheck={false}
        error={errors.snapshot}
        helperText={
          errors.snapshot
            ? undefined
            : 'Pin a dated model version. Runs use the model id when this is blank.'
        }
        onChange={(event) => setSnapshot(event.target.value)}
      />
      {provider === 'anthropic' &&
      selectedModel &&
      offersThinking(selectedModel) ? (
        <div className="flex items-center gap-3">
          <span className="text-meta text-ink">Default thinking</span>
          <ThinkingChoice
            label="Default thinking"
            className="ml-auto"
            levels={selectedModel.thinkingLevels}
            value={thinkingForModel(selectedModel, thinking)}
            disabled={busy}
            onChange={setThinking}
          />
        </div>
      ) : null}
      {stored && !replacing ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-meta text-ink">
            {`Key ending ${stored.lastFour}, set ${formatDate(stored.setAt)}`}
          </p>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => setReplacing(true)}
          >
            Replace key
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            loading={remove.isPending}
            disabled={busy}
            onClick={() => remove.mutate({ key: { action: 'remove' } })}
          >
            Remove key
          </Button>
        </div>
      ) : (
        <Input
          label={
            provider === 'ollama'
              ? stored
                ? 'New bearer token (optional)'
                : 'Bearer token (optional)'
              : stored
                ? `New ${providerMeta.label} API key`
                : `${providerMeta.label} API key`
          }
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={key}
          error={errors.key}
          helperText={
            errors.key
              ? undefined
              : provider === 'ollama'
                ? 'No API key is required for local Ollama. Only set a bearer token if Ollama is behind a private reverse proxy.'
                : `Your organisation's ${providerMeta.label} key. Obiter stores it encrypted and never shows it again.`
          }
          onChange={(event) => setKey(event.target.value)}
        />
      )}
      {provider !== 'ollama' && (!settings.model || !stored) ? (
        <p className="text-meta text-muted">
          Runs are refused until a model and key are set.
        </p>
      ) : null}
      <div className="flex items-center gap-3">
        <Button type="submit" loading={save.isPending} disabled={busy}>
          Save model
        </Button>
        {onDone ? (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={onDone}
          >
            Cancel
          </Button>
        ) : null}
        {replacing ? (
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => {
              setReplacing(false)
              setKey('')
            }}
          >
            Keep current key
          </Button>
        ) : null}
      </div>
      {save.error ? <ErrorNotice message={save.error.message} /> : null}
      {remove.error ? <ErrorNotice message={remove.error.message} /> : null}
    </form>
  )
}
