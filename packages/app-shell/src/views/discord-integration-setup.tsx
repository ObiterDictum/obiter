import { buttonClassName } from '@obiter/ui'
import { ArrowSquareOut } from '@obiter/ui/icons'
import type { DiscordBotPublicStatus } from '@obiter/contracts'
import { SectionHeading } from './settings-fields'

export function DiscordIntegrationSetup({
  status,
}: {
  status: DiscordBotPublicStatus | null
}) {
  const botName = status?.botName ?? 'Heilbron'
  const primaryCommand = status?.primaryCommand ?? 'ask'
  const inviteUrl = status?.available ? status.inviteUrl : null

  return (
    <section
      aria-labelledby="discord-setup-heading"
      className="flex flex-col gap-5 rounded-lg bg-surface p-6 shadow-sm ring-1 ring-line"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionHeading
          id="discord-setup-heading"
          level="h3"
          title={`Add ${botName} to Discord`}
          description="Obiter runs one shared Discord bot. Once Obiter staff approves your server, members can ask legal questions and open ontology maps directly in Discord."
        />
        {inviteUrl ? (
          <a
            href={inviteUrl}
            target="_blank"
            rel="noreferrer"
            className={buttonClassName({
              variant: 'primary',
              size: 'sm',
              className: 'gap-1.5',
            })}
          >
            Add to Discord
            <ArrowSquareOut size={14} aria-hidden />
          </a>
        ) : (
          <span className="inline-flex h-control items-center rounded-md border border-line bg-canvas px-3 text-caption text-muted">
            Managed by Obiter staff
          </span>
        )}
      </div>

      <dl className="grid gap-3 border-t border-line pt-4 text-caption @[36rem]:grid-cols-3">
        <div>
          <dt className="text-subtle">Slash commands</dt>
          <dd className="mt-0.5 font-mono text-ink">
            /{primaryCommand}, /research, /map
          </dd>
        </div>
        <div>
          <dt className="text-subtle">Ontology maps</dt>
          <dd className="mt-0.5 text-ink">
            {status?.activityEnabled
              ? 'Interactive Discord Activity + browser link'
              : 'Preview + browser link'}
          </dd>
        </div>
        <div>
          <dt className="text-subtle">Server approval</dt>
          <dd className="mt-0.5 text-ink">
            Enrolled and managed by Obiter staff
          </dd>
        </div>
      </dl>
    </section>
  )
}
