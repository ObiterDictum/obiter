import { useState, type FormEvent } from 'react'
import { Button, Input, Select, Switch } from '@obiter/ui'
import { ShieldCheck } from '@obiter/ui/icons'
import type {
  ChannelPlatform,
  CreateIntegrationConnectionRequest,
  IntegrationConnectionScope,
} from '@obiter/contracts'
import {
  useCreateChannelIdentity,
  useCreateIntegrationConnection,
} from '../integrations-connections'

const PROVIDER_OPTIONS = [
  { value: 'microsoft_365', label: 'Microsoft 365' },
  { value: 'slack', label: 'Slack' },
  { value: 'imap_smtp', label: 'IMAP / SMTP' },
  { value: 'custom_mcp', label: 'Custom MCP' },
]

const PROVIDER_LABELS = {
  microsoft_365: 'Microsoft 365',
  slack: 'Slack',
  imap_smtp: 'IMAP / SMTP',
  custom_mcp: 'Custom MCP',
} as const

export function providerLabel(provider: string): string {
  switch (provider) {
    case 'microsoft_365':
      return PROVIDER_LABELS.microsoft_365
    case 'slack':
      return PROVIDER_LABELS.slack
    case 'imap_smtp':
      return PROVIDER_LABELS.imap_smtp
    case 'custom_mcp':
      return PROVIDER_LABELS.custom_mcp
    default:
      return provider
  }
}

const PLATFORM_OPTIONS = [
  { value: 'slack', label: 'Slack' },
  { value: 'teams', label: 'Microsoft Teams' },
  { value: 'discord', label: 'Discord' },
]

export const PLATFORM_LABELS = {
  slack: 'Slack',
  teams: 'Microsoft Teams',
  discord: 'Discord',
} as const satisfies Record<ChannelPlatform, string>

export function connectionErrorMessage(
  error: unknown,
  fallback: string,
): string {
  return error instanceof Error && error.message ? error.message : fallback
}

export function ConnectIntegrationForm({
  canManage,
  onClose,
}: {
  canManage: boolean
  onClose: () => void
}) {
  const [provider, setProvider] = useState('microsoft_365')
  const [scope, setScope] = useState<IntegrationConnectionScope>('personal')
  const [displayLabel, setDisplayLabel] = useState('')
  const [endpoint, setEndpoint] = useState('')
  const [secretToken, setSecretToken] = useState('')
  const [readOnlyOverride, setReadOnlyOverride] = useState(true)
  const createConnection = useCreateIntegrationConnection()

  const scopeOptions = canManage
    ? [
        { value: 'personal', label: 'Personal' },
        { value: 'org', label: 'Organisation' },
      ]
    : [{ value: 'personal', label: 'Personal' }]

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmedLabel = displayLabel.trim()
    const trimmedSecret = secretToken.trim()
    const trimmedEndpoint = endpoint.trim()
    if (!trimmedLabel || !trimmedSecret) return

    const credentials: CreateIntegrationConnectionRequest['credentials'] =
      trimmedEndpoint
        ? { token: trimmedSecret, endpoint: trimmedEndpoint }
        : { token: trimmedSecret }

    createConnection.mutate(
      {
        provider,
        scope: canManage ? scope : 'personal',
        displayLabel: trimmedLabel,
        credentials,
        readOnlyOverride,
      },
      {
        onSuccess: () => {
          setDisplayLabel('')
          setEndpoint('')
          setSecretToken('')
          setReadOnlyOverride(true)
          onClose()
        },
      },
    )
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-4 rounded-md border border-line bg-raised p-4"
    >
      <div className="grid grid-cols-1 gap-3 @[36rem]:grid-cols-2">
        <Select
          label="Provider"
          value={provider}
          options={PROVIDER_OPTIONS}
          onValueChange={(value) => {
            if (value) setProvider(value)
          }}
        />
        <Select
          label="Scope"
          value={canManage ? scope : 'personal'}
          options={scopeOptions}
          onValueChange={(value) => {
            if (value === 'org' || value === 'personal') setScope(value)
          }}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 @[36rem]:grid-cols-2">
        <Input
          label="Display label"
          placeholder="e.g. Microsoft 365 Outlook"
          value={displayLabel}
          onChange={(event) => setDisplayLabel(event.target.value)}
          required
        />
        <Input
          label="API token or secret"
          type="password"
          placeholder="Paste credential"
          value={secretToken}
          onChange={(event) => setSecretToken(event.target.value)}
          required
        />
      </div>

      {provider === 'imap_smtp' || provider === 'custom_mcp' ? (
        <Input
          label="Endpoint or server host"
          placeholder={
            provider === 'imap_smtp'
              ? 'imaps://mail.firm.co.uk:993'
              : 'https://mcp.firm.co.uk/sse'
          }
          value={endpoint}
          onChange={(event) => setEndpoint(event.target.value)}
        />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Switch
          label="Default to read-only override"
          checked={readOnlyOverride}
          onCheckedChange={setReadOnlyOverride}
        >
          Read-only by default (recommended)
        </Switch>
      </div>

      <div className="flex items-start gap-2 rounded-sm bg-fill px-3 py-2 text-caption text-muted">
        <ShieldCheck
          size={15}
          aria-hidden
          className="mt-0.5 shrink-0 text-success"
        />
        <span>
          Credentials are encrypted at rest via AES-256-GCM and wiped
          automatically on member departure.
        </span>
      </div>

      {createConnection.isError ? (
        <p role="alert" className="text-caption text-danger">
          {connectionErrorMessage(
            createConnection.error,
            'Could not save integration connection.',
          )}
        </p>
      ) : null}

      <div className="flex items-center justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          variant="primary"
          disabled={
            createConnection.isPending ||
            !displayLabel.trim() ||
            !secretToken.trim()
          }
        >
          {createConnection.isPending ? 'Saving…' : 'Save connection'}
        </Button>
      </div>
    </form>
  )
}

export function LinkIdentityForm({ onClose }: { onClose: () => void }) {
  const [platform, setPlatform] = useState<ChannelPlatform>('slack')
  const [externalTenantId, setExternalTenantId] = useState('')
  const [externalUserId, setExternalUserId] = useState('')
  const [externalHandle, setExternalHandle] = useState('')
  const createIdentity = useCreateChannelIdentity()

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (
      !externalTenantId.trim() ||
      !externalUserId.trim() ||
      !externalHandle.trim()
    ) {
      return
    }
    createIdentity.mutate(
      {
        platform,
        externalTenantId: externalTenantId.trim(),
        externalUserId: externalUserId.trim(),
        externalHandle: externalHandle.trim(),
      },
      {
        onSuccess: () => {
          setExternalTenantId('')
          setExternalUserId('')
          setExternalHandle('')
          onClose()
        },
      },
    )
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 rounded-md border border-line bg-raised p-4"
    >
      <div className="grid grid-cols-1 gap-3 @[36rem]:grid-cols-2">
        <Select
          label="Platform"
          value={platform}
          options={PLATFORM_OPTIONS}
          onValueChange={(value) => {
            if (value === 'slack' || value === 'teams' || value === 'discord') {
              setPlatform(value)
            }
          }}
        />
        <Input
          label="External handle"
          placeholder="e.g. @karl or karl@firm.co.uk"
          value={externalHandle}
          onChange={(event) => setExternalHandle(event.target.value)}
          required
        />
      </div>

      <div className="grid grid-cols-1 gap-3 @[36rem]:grid-cols-2">
        <Input
          label="External tenant ID"
          placeholder="Workspace or Azure tenant ID"
          value={externalTenantId}
          onChange={(event) => setExternalTenantId(event.target.value)}
          required
        />
        <Input
          label="External user ID"
          placeholder="Platform member ID"
          value={externalUserId}
          onChange={(event) => setExternalUserId(event.target.value)}
          required
        />
      </div>

      {createIdentity.isError ? (
        <p role="alert" className="text-caption text-danger">
          {connectionErrorMessage(
            createIdentity.error,
            'Could not link channel identity.',
          )}
        </p>
      ) : null}

      <div className="flex items-center justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          variant="primary"
          disabled={
            createIdentity.isPending ||
            !externalTenantId.trim() ||
            !externalUserId.trim() ||
            !externalHandle.trim()
          }
        >
          {createIdentity.isPending ? 'Linking…' : 'Link identity'}
        </Button>
      </div>
    </form>
  )
}
