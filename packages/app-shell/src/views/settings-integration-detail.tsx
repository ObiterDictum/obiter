import { Link } from '@tanstack/react-router'
import { Skeleton } from '@obiter/ui'
import { ArrowLeft } from '@obiter/ui/icons'
import type { DiscordIntegration } from '@obiter/contracts'
import type { Integration, IntegrationStatus } from '../integrations-catalogue'
import { DiscordIntegrationSetup } from './discord-integration-setup'
import { IntegrationAccess } from './integration-access'
import { IntegrationCapabilities } from './integration-capabilities'
import { IntegrationDetailHeader } from './integration-detail-header'

export function IntegrationDetail({
  integration,
  status,
  organisationName,
  canManage,
  discordConfig = null,
}: {
  integration: Integration
  status: IntegrationStatus
  organisationName: string
  canManage: boolean
  discordConfig?: DiscordIntegration | null
}) {
  const live = status === 'connected' || status === 'available'
  const planned = status === 'planned'

  return (
    <div className="flex flex-col gap-7">
      <div>
        <Link
          to="/settings"
          search={{ section: 'integrations' }}
          className="inline-flex items-center gap-1.5 rounded text-meta text-muted transition-colors duration-150 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <ArrowLeft size={14} aria-hidden />
          All integrations
        </Link>
      </div>

      <IntegrationDetailHeader
        integration={integration}
        status={status}
        action={<DetailAction status={status} />}
      />

      <div className="grid items-start gap-6 @pane:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-6">
          <p className="max-w-[68ch] text-meta text-muted">
            {integration.description}
          </p>
          {integration.id === 'discord' ? (
            <DiscordIntegrationSetup
              config={discordConfig}
              canManage={canManage}
            />
          ) : null}
          <IntegrationCapabilities
            integration={integration}
            enabled={status === 'connected'}
            planned={planned}
          />
        </div>
        <IntegrationAccess
          integration={integration}
          organisationName={organisationName}
          canManage={canManage}
          approvalOn={live}
        />
      </div>
    </div>
  )
}

function DetailAction({ status }: { status: IntegrationStatus }) {
  if (status === 'checking') return <Skeleton className="h-control w-36" />
  if (status === 'planned') {
    return (
      <span className="inline-flex h-control items-center rounded-md border border-line bg-surface px-3 text-caption text-muted">
        Planned. Not available yet.
      </span>
    )
  }
  return null
}
