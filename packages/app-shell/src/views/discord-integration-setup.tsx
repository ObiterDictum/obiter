import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, Input, Switch, buttonClassName } from '@obiter/ui'
import { ArrowSquareOut, Eye, EyeSlash } from '@obiter/ui/icons'
import {
  buildDiscordInviteUrl,
  discordIntegrationUpdateRequestSchema,
  discordSnowflakeSchema,
  type DiscordIntegration,
} from '@obiter/contracts'
import {
  DISCORD_INTEGRATION_QUERY_KEY,
  checkDiscordIntegration,
  disconnectDiscordIntegration,
  saveDiscordIntegration,
} from '../discord-integration-api'
import { ErrorNotice, SavedNotice, SectionHeading } from './settings-fields'

function parseSnowflakeList(raw: string): string[] {
  return raw
    .split(/[\s,]+/u)
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
}

export function DiscordIntegrationSetup({
  config,
  canManage,
}: {
  config: DiscordIntegration | null
  canManage: boolean
}) {
  return (
    <DiscordIntegrationForm
      key={config?.updatedAt ?? 'unconfigured'}
      config={config}
      canManage={canManage}
    />
  )
}

function DiscordIntegrationForm({
  config,
  canManage,
}: {
  config: DiscordIntegration | null
  canManage: boolean
}) {
  const queryClient = useQueryClient()
  const [enabled, setEnabled] = useState(config?.enabled ?? false)
  const [botName, setBotName] = useState(config?.botName ?? 'Heilbron')
  const [primaryCommand, setPrimaryCommand] = useState(
    config?.primaryCommand ?? 'ask',
  )
  const [applicationId, setApplicationId] = useState(
    config?.applicationId ?? '',
  )
  const [botToken, setBotToken] = useState('')
  const [showToken, setShowToken] = useState(false)
  const [teamGuildIds, setTeamGuildIds] = useState(
    config?.teamGuildIds.join(', ') ?? '',
  )
  const [studentGuildIds, setStudentGuildIds] = useState(
    config?.studentGuildIds.join(', ') ?? '',
  )
  const [allowDirectMessages, setAllowDirectMessages] = useState(
    config?.allowDirectMessages ?? false,
  )
  const [autoCreateThread, setAutoCreateThread] = useState(
    config?.autoCreateThread ?? true,
  )
  const [activityEnabled, setActivityEnabled] = useState(
    config?.activityEnabled ?? false,
  )
  const [activityFallbackUrl, setActivityFallbackUrl] = useState(
    config?.activityFallbackUrl ?? '',
  )
  const [validationError, setValidationError] = useState<string | null>(null)
  const [savedNotice, setSavedNotice] = useState<string | null>(null)
  const [checkNotice, setCheckNotice] = useState<{
    ok: boolean
    message: string
  } | null>(null)

  const saveMutation = useMutation({
    mutationFn: saveDiscordIntegration,
    onSuccess: (updated) => {
      queryClient.setQueryData(DISCORD_INTEGRATION_QUERY_KEY, updated)
      setBotToken('')
      setValidationError(null)
      setSavedNotice('Discord settings saved.')
    },
  })

  const checkMutation = useMutation({
    mutationFn: checkDiscordIntegration,
    onSuccess: (result) => {
      setCheckNotice({ ok: result.ok, message: result.message })
      void queryClient.invalidateQueries({
        queryKey: DISCORD_INTEGRATION_QUERY_KEY,
      })
    },
  })

  const disconnectMutation = useMutation({
    mutationFn: disconnectDiscordIntegration,
    onSuccess: () => {
      queryClient.setQueryData(DISCORD_INTEGRATION_QUERY_KEY, null)
      setCheckNotice(null)
      setSavedNotice('Discord disconnected.')
    },
  })

  const trimmedAppId = applicationId.trim()
  const inviteUrl = discordSnowflakeSchema.safeParse(trimmedAppId).success
    ? buildDiscordInviteUrl(trimmedAppId)
    : null

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSavedNotice(null)
    setCheckNotice(null)

    const payload = {
      enabled,
      botName: botName.trim(),
      primaryCommand: primaryCommand.trim().toLowerCase(),
      applicationId: trimmedAppId.length > 0 ? trimmedAppId : null,
      ...(botToken.trim().length > 0 ? { botToken: botToken.trim() } : {}),
      teamGuildIds: parseSnowflakeList(teamGuildIds),
      studentGuildIds: parseSnowflakeList(studentGuildIds),
      allowDirectMessages,
      autoCreateThread,
      activityEnabled,
      activityFallbackUrl:
        activityFallbackUrl.trim().length > 0
          ? activityFallbackUrl.trim()
          : null,
    }

    const parsed = discordIntegrationUpdateRequestSchema.safeParse(payload)
    if (!parsed.success) {
      setValidationError(
        parsed.error.issues[0]?.message ?? 'Check the Discord settings fields.',
      )
      return
    }
    if (parsed.data.enabled && !config?.hasBotToken && !parsed.data.botToken) {
      setValidationError('A Discord Bot Token is required to enable the bot.')
      return
    }

    setValidationError(null)
    saveMutation.mutate(parsed.data)
  }

  const busy =
    saveMutation.isPending ||
    checkMutation.isPending ||
    disconnectMutation.isPending
  const mutationError =
    validationError ??
    (saveMutation.error instanceof Error ? saveMutation.error.message : null) ??
    (checkMutation.error instanceof Error
      ? checkMutation.error.message
      : null) ??
    (disconnectMutation.error instanceof Error
      ? disconnectMutation.error.message
      : null)

  return (
    <section
      aria-labelledby="discord-setup-heading"
      className="flex flex-col gap-5 rounded-lg bg-surface p-6 shadow-sm ring-1 ring-line"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionHeading
          id="discord-setup-heading"
          level="h3"
          title="Bot setup"
          description="Connect a Discord bot token so the agent answers questions and posts ontology maps in enrolled servers."
        />
        {inviteUrl ? (
          <a
            href={inviteUrl}
            target="_blank"
            rel="noreferrer"
            className={buttonClassName({
              variant: 'secondary',
              size: 'sm',
              className: 'gap-1.5',
            })}
          >
            Invite bot to server
            <ArrowSquareOut size={14} aria-hidden />
          </a>
        ) : null}
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="grid gap-4 @[36rem]:grid-cols-2">
          <Input
            label="Bot display name"
            value={botName}
            disabled={!canManage || busy}
            onChange={(event) => setBotName(event.target.value)}
            helperText="Shown in Discord replies and ontology map footers (for example Heilbron or Goff)."
          />
          <Input
            label="Primary slash command"
            value={primaryCommand}
            disabled={!canManage || busy}
            onChange={(event) => setPrimaryCommand(event.target.value)}
            helperText="Registers /ask (or your custom command) alongside /research and /map."
          />
        </div>

        <div className="grid gap-4 @[36rem]:grid-cols-2">
          <Input
            label="Discord Application ID"
            value={applicationId}
            disabled={!canManage || busy}
            onChange={(event) => setApplicationId(event.target.value)}
            placeholder="123456789012345678"
            helperText="Found under General Information in the Discord Developer Portal."
          />
          <Input
            label="Discord Bot Token"
            type={showToken ? 'text' : 'password'}
            autoComplete="new-password"
            value={botToken}
            disabled={!canManage || busy}
            onChange={(event) => setBotToken(event.target.value)}
            placeholder={
              config?.hasBotToken
                ? 'Saved — enter a new token to replace'
                : 'Paste bot token'
            }
            helperText={
              config?.botUsername
                ? `Verified bot account: ${config.botUsername}`
                : 'Stored encrypted on the server and never returned to the browser.'
            }
            trailing={
              <button
                type="button"
                aria-label={showToken ? 'Hide bot token' : 'Show bot token'}
                aria-pressed={showToken}
                onClick={() => setShowToken((shown) => !shown)}
                className="pointer-events-auto rounded p-1 text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                {showToken ? <EyeSlash size={16} /> : <Eye size={16} />}
              </button>
            }
          />
        </div>

        <div className="grid gap-4 @[36rem]:grid-cols-2">
          <Input
            label="Team server IDs"
            value={teamGuildIds}
            disabled={!canManage || busy}
            onChange={(event) => setTeamGuildIds(event.target.value)}
            placeholder="987654321098765432"
            helperText="Comma-separated Discord server IDs enrolled for your team."
          />
          <Input
            label="Student server IDs"
            value={studentGuildIds}
            disabled={!canManage || busy}
            onChange={(event) => setStudentGuildIds(event.target.value)}
            placeholder="Optional comma-separated server IDs"
            helperText="Isolated student servers that do not share team sessions."
          />
        </div>

        <div className="flex flex-col gap-3 rounded-md border border-line bg-canvas p-4">
          <Switch
            label="Enable Discord bot"
            checked={enabled}
            disabled={!canManage || busy}
            onCheckedChange={setEnabled}
          />
          <Switch
            label="Create a thread for each question"
            checked={autoCreateThread}
            disabled={!canManage || busy}
            onCheckedChange={setAutoCreateThread}
          />
          <Switch
            label="Allow direct messages"
            checked={allowDirectMessages}
            disabled={!canManage || busy}
            onCheckedChange={setAllowDirectMessages}
          />
          <Switch
            label="Launch ontology maps as a Discord Activity"
            checked={activityEnabled}
            disabled={!canManage || busy}
            onCheckedChange={setActivityEnabled}
          />
        </div>

        <Input
          label="Browser fallback URL for ontology maps"
          value={activityFallbackUrl}
          disabled={!canManage || busy}
          onChange={(event) => setActivityFallbackUrl(event.target.value)}
          placeholder="https://app.useobiter.com/maps"
          helperText="Used as the Open in browser button whenever Discord Activity launch is unavailable."
        />

        {mutationError ? <ErrorNotice message={mutationError} /> : null}
        {checkNotice ? (
          checkNotice.ok ? (
            <SavedNotice message={checkNotice.message} show />
          ) : (
            <ErrorNotice message={checkNotice.message} />
          )
        ) : null}
        <SavedNotice message={savedNotice ?? ''} show={savedNotice !== null} />

        {canManage ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button type="submit" disabled={busy}>
              {saveMutation.isPending ? 'Saving…' : 'Save settings'}
            </Button>
            {config?.hasBotToken ? (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    setSavedNotice(null)
                    checkMutation.mutate()
                  }}
                >
                  {checkMutation.isPending ? 'Testing…' : 'Test connection'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => disconnectMutation.mutate()}
                >
                  Disconnect
                </Button>
              </>
            ) : null}
          </div>
        ) : (
          <p className="text-caption text-subtle">
            Only an owner or admin can configure the Discord bot.
          </p>
        )}
      </form>
    </section>
  )
}
