import { AgentConnections } from './settings-agent-connections'
import {
  OrganisationAgentAccessReadOnly,
  OrganisationAgentAccessSection,
} from './settings-agent-access'
import { OrganisationModelBlock } from './settings-agent-anthropic'
import { UserAgentModelSection } from './settings-agent-user-route'
import {
  AGENT_PROVIDERS,
  type MeResponse,
  type UserRole,
} from '@obiter/contracts'
import { Skeleton, Switch } from '@obiter/ui'
import {
  useOrganisationAgentSettings,
  useUpdateOrganisationAgentSettings,
} from '../agent-runs'
import { readDesktopBridge } from '../lib/desktop-bridge'
import { ErrorNotice, ReadOnlyField, SectionHeading } from './settings-fields'

const ADMIN_ONLY = 'Only an owner or admin can change this.'

function DeviceHistoryNotice() {
  if (readDesktopBridge()) return null
  return (
    <div className="max-w-[480px] border-b border-line pb-6">
      <SectionHeading
        id="settings-agent-history-heading"
        level="h3"
        title="Conversation history"
        description="Where your agent conversations are kept."
      />
      <p className="mt-2 text-meta text-muted">
        Conversation history is currently stored on Obiter's servers as well as
        on this device. Clearing site data removes only the copy in this
        browser. Matter chats and shared responses are stored on Obiter's
        servers.
      </p>
    </div>
  )
}

export function AgentSection({
  me,
  active,
}: {
  me: MeResponse
  active: boolean
}) {
  const organisation = me.organisation
  if (!organisation) return null
  return (
    <>
      <DeviceHistoryNotice />
      <UserAgentModelSection active={active} />
      <OrganisationAgentSettingsSection
        organisationId={organisation.id}
        role={me.user.role}
        active={active}
      />
    </>
  )
}

export function OrganisationAgentSettingsSection({
  organisationId,
  role,
  active,
}: {
  organisationId: string
  role: UserRole | null
  active: boolean
}) {
  const settings = useOrganisationAgentSettings(organisationId)
  const update = useUpdateOrganisationAgentSettings(organisationId)
  const canChange = role === 'owner' || role === 'admin'

  return (
    <section
      id="settings-agent"
      hidden={!active}
      aria-label="Agent"
      className="flex flex-col gap-8"
    >
      <div className="flex max-w-[480px] flex-col gap-6">
        {settings.isPending ? (
          <Skeleton className="h-10" />
        ) : settings.error ? (
          <ErrorNotice message={settings.error.message} />
        ) : canChange ? (
          <>
            <OrganisationAgentAccessSection
              settings={settings.data}
              pending={update.isPending}
              onUpdate={(patch) => update.mutate(patch)}
            />
            <OrganisationModelBlock
              organisationId={organisationId}
              settings={settings.data}
            />
            <AgentConnections organisationId={organisationId} />
            <div className="flex flex-col gap-4 border-t border-line pt-6">
              <SectionHeading
                id="settings-agent-sharing-heading"
                level="h3"
                title="Matter documents"
                description="Your question always goes to the provider. Matter documents go only if you allow it here."
              />
              <Switch
                label="Send matter documents to the model provider"
                checked={settings.data.matterTextToModel}
                disabled={update.isPending}
                onCheckedChange={(checked) =>
                  update.mutate({ matterTextToModel: checked })
                }
                className="self-start"
              >
                Send matter documents to the model provider
              </Switch>
              {update.error ? (
                <ErrorNotice message={update.error.message} />
              ) : null}
            </div>
            <div className="flex flex-col gap-4 border-t border-line pt-6">
              <SectionHeading
                id="settings-agent-user-routes-heading"
                level="h3"
                title="Personal model routes"
                description="People can connect their own model account for agent turns."
              />
              <div className="flex flex-col gap-1">
                <Switch
                  label="Allow personal model routes"
                  checked={settings.data.allowUserRoutes}
                  disabled={update.isPending}
                  onCheckedChange={(checked) =>
                    update.mutate(
                      checked
                        ? { allowUserRoutes: true }
                        : {
                            allowUserRoutes: false,
                            userRoutesMatterText: false,
                          },
                    )
                  }
                  className="self-start"
                >
                  Allow personal model routes
                </Switch>
                <p className="text-caption text-muted">
                  People can add their own provider details for agent turns.
                </p>
              </div>
              <div className="flex flex-col gap-1">
                <Switch
                  label="Send matter documents to personal model routes"
                  checked={settings.data.userRoutesMatterText}
                  disabled={update.isPending || !settings.data.allowUserRoutes}
                  onCheckedChange={(checked) =>
                    update.mutate({ userRoutesMatterText: checked })
                  }
                  className="self-start"
                >
                  Send matter documents to personal model routes
                </Switch>
                <p className="text-caption text-muted">
                  Matter documents may go to a provider a person configured
                  themselves.
                </p>
              </div>
            </div>
          </>
        ) : (
          <dl className="flex flex-col gap-4">
            <OrganisationAgentAccessReadOnly
              settings={settings.data}
              helper={ADMIN_ONLY}
            />
            {settings.data.model ? (
              <>
                <ReadOnlyField
                  label="Provider"
                  value={
                    settings.data.model.provider === 'ollama'
                      ? `${AGENT_PROVIDERS.ollama.label} (Zero egress · Local)`
                      : AGENT_PROVIDERS[settings.data.model.provider].label
                  }
                />
                <ReadOnlyField
                  label="Model"
                  value={settings.data.model.modelId}
                  helper={ADMIN_ONLY}
                />
                {settings.data.model.baseUrl ? (
                  <ReadOnlyField
                    label="Base URL"
                    value={settings.data.model.baseUrl}
                    helper={ADMIN_ONLY}
                  />
                ) : null}
              </>
            ) : (
              <ReadOnlyField
                label="Model"
                value="No model is set for this organisation."
                helper={ADMIN_ONLY}
              />
            )}
            <ReadOnlyField
              label="Send matter documents to the model provider"
              value={settings.data.matterTextToModel ? 'Allowed' : 'Off'}
              helper={ADMIN_ONLY}
            />
            <ReadOnlyField
              label="Allow personal model routes"
              value={settings.data.allowUserRoutes ? 'Allowed' : 'Off'}
              helper={ADMIN_ONLY}
            />
            <ReadOnlyField
              label="Send matter documents to personal model routes"
              value={settings.data.userRoutesMatterText ? 'Allowed' : 'Off'}
              helper={ADMIN_ONLY}
            />
          </dl>
        )}
      </div>
    </section>
  )
}
