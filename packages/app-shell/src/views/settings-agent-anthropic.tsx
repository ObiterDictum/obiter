import { useState } from 'react'
import {
  OLLAMA_DEFAULT_BASE_URL,
  type OrganisationAgentSettings,
} from '@obiter/contracts'
import { Badge, Button } from '@obiter/ui'
import { thinkingName } from '../agent-models'
import { AgentModelForm } from './settings-agent-model'
import { SectionHeading } from './settings-fields'

export function OrganisationModelBlock({
  organisationId,
  settings,
}: {
  organisationId: string
  settings: OrganisationAgentSettings
}) {
  const isOllama = settings.model?.provider === 'ollama'
  const configured = Boolean(
    settings.model && (isOllama || settings.keyLastFour),
  )
  const [editing, setEditing] = useState(!configured)
  return (
    <div className="flex flex-col gap-4">
      <SectionHeading
        id="settings-agent-heading"
        level="h3"
        title="Organisation model"
        description="Your organisation's own model provider account, and the default model for new conversations."
      />
      {editing || !configured || !settings.model ? (
        <AgentModelForm
          key={[
            settings.model?.provider,
            settings.model?.modelId,
            settings.model?.snapshot,
            settings.model?.baseUrl,
            settings.keySetAt,
          ].join('|')}
          organisationId={organisationId}
          settings={settings}
          onDone={configured ? () => setEditing(false) : undefined}
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-item text-ink">
                {settings.model.modelId}
              </span>
              {isOllama ? (
                <Badge tone="success">Zero egress · Local</Badge>
              ) : null}
            </div>
            <div className="text-caption text-muted">
              {isOllama
                ? `${settings.model.baseUrl ?? OLLAMA_DEFAULT_BASE_URL}${settings.keyLastFour ? ` · Token ending ${settings.keyLastFour}` : ' · No API key required'}`
                : `${settings.model.provider === 'anthropic' ? `${thinkingName(settings.thinking ?? 'off')} thinking · ` : ''}Key ending ${settings.keyLastFour}`}
            </div>
          </div>
          <Button variant="secondary" onClick={() => setEditing(true)}>
            Edit
          </Button>
        </div>
      )}
    </div>
  )
}
