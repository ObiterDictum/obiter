import { useState } from 'react'
import { Badge, Button, Card, CardBody, CardHead, Switch } from '@obiter/ui'
import {
  Link as LinkIcon,
  Lock,
  Plus,
  ShieldCheck,
  Trash,
  User,
  Users,
  Warning,
} from '@obiter/ui/icons'
import type { ChannelIdentity, IntegrationConnection } from '@obiter/contracts'
import {
  useChannelIdentities,
  useDeleteChannelIdentity,
  useIntegrationConnections,
  useRevokeIntegrationConnection,
  useUpdateIntegrationPolicy,
} from '../integrations-connections'
import {
  ConnectIntegrationForm,
  LinkIdentityForm,
  PLATFORM_LABELS,
  connectionErrorMessage,
  providerLabel,
} from './settings-integrations-connections-forms'

function hasGatedWritePolicy(connection: IntegrationConnection): boolean {
  return Object.values(connection.toolPolicy).some((allowed) => !allowed)
}

export function GovernedConnectionsPanel({
  canManage,
}: {
  canManage: boolean
}) {
  return (
    <div className="flex flex-col gap-6">
      <ActiveConnectionsCard canManage={canManage} />
      <ChannelIdentitiesCard />
    </div>
  )
}

function ActiveConnectionsCard({ canManage }: { canManage: boolean }) {
  const [showForm, setShowForm] = useState(false)
  const connectionsQuery = useIntegrationConnections()
  const updatePolicy = useUpdateIntegrationPolicy()
  const revokeConnection = useRevokeIntegrationConnection()
  const connections = connectionsQuery.data?.connections ?? []

  return (
    <Card className="border border-line">
      <CardHead
        titleId="active-connections-heading"
        title={
          <span className="inline-flex items-center gap-2">
            <span>Active connections</span>
            <Badge tone="neutral">{connections.length}</Badge>
          </span>
        }
      >
        <Button
          size="sm"
          variant={showForm ? 'secondary' : 'primary'}
          onClick={() => setShowForm((open) => !open)}
        >
          <Plus size={14} aria-hidden />
          {showForm ? 'Close' : 'Connect'}
        </Button>
      </CardHead>
      <CardBody className="flex flex-col gap-4">
        <p className="text-meta text-muted">
          Governed connectors bind credentials per member or organisation.
          Read-only mode blocks write tools by default until explicitly lifted.
        </p>

        {showForm ? (
          <ConnectIntegrationForm
            canManage={canManage}
            onClose={() => setShowForm(false)}
          />
        ) : null}

        {connectionsQuery.isError ? (
          <p role="alert" className="text-meta text-danger">
            {connectionErrorMessage(
              connectionsQuery.error,
              'Could not load active connections.',
            )}
          </p>
        ) : connectionsQuery.isPending ? (
          <p className="text-meta text-subtle">Loading active connections…</p>
        ) : connections.length === 0 ? (
          <div className="rounded-md border border-dashed border-line px-4 py-5 text-meta text-muted">
            No governed connections configured yet. Use Connect to add Microsoft
            365, Slack, IMAP/SMTP, or a custom MCP server.
          </div>
        ) : (
          <ul className="divide-y divide-line rounded-md border border-line bg-raised">
            {connections.map((connection) => {
              const lockedByRole = connection.scope === 'org' && !canManage
              const isRevoked = connection.status === 'revoked'
              const isDisabled =
                lockedByRole ||
                isRevoked ||
                updatePolicy.isPending ||
                revokeConnection.isPending
              const gatedWrites =
                !connection.readOnlyOverride && hasGatedWritePolicy(connection)
              return (
                <li
                  key={connection.id}
                  className="flex flex-col gap-3 px-4 py-3.5 @[44rem]:flex-row @[44rem]:items-center @[44rem]:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-item font-medium text-ink">
                        {connection.displayLabel}
                      </span>
                      <Badge
                        tone={connection.scope === 'org' ? 'brand' : 'neutral'}
                      >
                        {connection.scope === 'org' ? (
                          <Users size={12} aria-hidden />
                        ) : (
                          <User size={12} aria-hidden />
                        )}
                        {connection.scope === 'org'
                          ? 'Organisation'
                          : 'Personal'}
                      </Badge>
                      {connection.status === 'connected' ? (
                        <Badge
                          tone={
                            connection.readOnlyOverride ? 'success' : 'warning'
                          }
                        >
                          {connection.readOnlyOverride ? (
                            <Lock size={12} aria-hidden />
                          ) : (
                            <Warning size={12} aria-hidden />
                          )}
                          {connection.readOnlyOverride
                            ? 'Read-only'
                            : gatedWrites
                              ? 'Writes gated'
                              : 'Writes enabled'}
                        </Badge>
                      ) : (
                        <Badge
                          tone={
                            connection.status === 'error' ? 'danger' : 'neutral'
                          }
                        >
                          {connection.status === 'error' ? 'Error' : 'Revoked'}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-caption text-subtle">
                      {providerLabel(connection.provider)}
                      {connection.hasCredentials
                        ? ' · Encrypted credentials stored'
                        : ' · Credentials wiped'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Switch
                      label={`Read-only mode for ${connection.displayLabel}`}
                      checked={connection.readOnlyOverride}
                      disabled={isDisabled}
                      onCheckedChange={(checked) => {
                        updatePolicy.mutate({
                          connectionId: connection.id,
                          policy: {
                            readOnlyOverride: checked,
                            toolPolicy: connection.toolPolicy,
                          },
                        })
                      }}
                    >
                      {connection.readOnlyOverride
                        ? 'Read-only'
                        : 'Writes enabled'}
                    </Switch>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={isDisabled}
                      aria-label={`Revoke ${connection.displayLabel}`}
                      onClick={() => revokeConnection.mutate(connection.id)}
                    >
                      <Trash size={14} aria-hidden />
                      Revoke
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </CardBody>
    </Card>
  )
}

function ChannelIdentitiesCard() {
  const [showForm, setShowForm] = useState(false)
  const identitiesQuery = useChannelIdentities()
  const deleteIdentity = useDeleteChannelIdentity()
  const identities = identitiesQuery.data?.identities ?? []

  return (
    <Card className="border border-line">
      <CardHead
        titleId="channel-identities-heading"
        title={
          <span className="inline-flex items-center gap-2">
            <span>Verified channel identities</span>
            <Badge tone="neutral">{identities.length}</Badge>
          </span>
        }
      >
        <Button
          size="sm"
          variant={showForm ? 'secondary' : 'primary'}
          onClick={() => setShowForm((open) => !open)}
        >
          <LinkIcon size={14} aria-hidden />
          {showForm ? 'Close' : 'Link identity'}
        </Button>
      </CardHead>
      <CardBody className="flex flex-col gap-4">
        <p className="text-meta text-muted">
          Link your Slack, Microsoft Teams, or Discord account so incoming
          channel requests bind strictly to your Obiter actor and fail closed
          for unverified senders.
        </p>

        {showForm ? (
          <LinkIdentityForm onClose={() => setShowForm(false)} />
        ) : null}

        {identitiesQuery.isError ? (
          <p role="alert" className="text-meta text-danger">
            {connectionErrorMessage(
              identitiesQuery.error,
              'Could not load verified channel identities.',
            )}
          </p>
        ) : identitiesQuery.isPending ? (
          <p className="text-meta text-subtle">
            Loading verified channel identities…
          </p>
        ) : identities.length === 0 ? (
          <div className="rounded-md border border-dashed border-line px-4 py-5 text-meta text-muted">
            No channel identities linked yet. Link your Slack, Microsoft Teams,
            or Discord handle to authorise channel-triggered actions.
          </div>
        ) : (
          <ul className="divide-y divide-line rounded-md border border-line bg-raised">
            {identities.map((identity: ChannelIdentity) => (
              <li
                key={identity.id}
                className="flex flex-col gap-2 px-4 py-3 @[38rem]:flex-row @[38rem]:items-center @[38rem]:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="brand">
                      {PLATFORM_LABELS[identity.platform]}
                    </Badge>
                    <span className="text-item font-medium text-ink">
                      {identity.externalHandle}
                    </span>
                    <Badge tone="success">
                      <ShieldCheck size={12} aria-hidden />
                      Verified
                    </Badge>
                  </div>
                  <p className="mt-1 font-mono text-caption text-subtle">
                    Tenant {identity.externalTenantId} · User{' '}
                    {identity.externalUserId}
                  </p>
                </div>

                <Button
                  size="sm"
                  variant="ghost"
                  disabled={deleteIdentity.isPending}
                  aria-label={`Unlink ${identity.externalHandle}`}
                  onClick={() => deleteIdentity.mutate(identity.id)}
                >
                  <Trash size={14} aria-hidden />
                  Unlink
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  )
}
