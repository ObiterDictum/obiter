import type {
  AgentAccessMode,
  AgentMonthlyUsage,
  OrganisationAgentSettings,
  OrganisationAgentSettingsUpdate,
} from '@obiter/contracts'
import { Switch } from '@obiter/ui'
import { SegmentedControl } from '../segmented-control'
import { ReadOnlyField, SectionHeading } from './settings-fields'

const ACCESS_MODE_OPTIONS = [
  { value: 'managed_eu' as const, label: 'Managed EU' },
  { value: 'byok' as const, label: 'BYOK' },
  { value: 'disabled' as const, label: 'Disabled' },
]

const ACCESS_MODE_LABELS = {
  managed_eu: 'Managed EU',
  byok: 'Bring your own key (BYOK)',
  disabled: 'Disabled',
} as const satisfies Record<AgentAccessMode, string>

function formatMicros(micros: number): string {
  return `$${(micros / 1_000_000).toFixed(2)}`
}

export function effectiveAccessMode(
  settings: OrganisationAgentSettings,
): AgentAccessMode {
  return settings.accessMode ?? (settings.model ? 'byok' : 'managed_eu')
}

export function MonthlyUsageCard({ usage }: { usage: AgentMonthlyUsage }) {
  const consumed = usage.usedMicros + usage.reservedMicros
  const ratio =
    usage.capMicros > 0
      ? Math.min(100, Math.round((consumed / usage.capMicros) * 100))
      : 0

  return (
    <div
      data-testid="agent-monthly-usage"
      className="flex flex-col gap-2 rounded-md border border-line bg-surface-subtle p-3"
    >
      <div className="flex items-center justify-between gap-4">
        <span className="text-caption font-medium text-ink">
          Monthly Managed EU usage ({usage.periodYm})
        </span>
        <span className="text-caption text-muted">
          {formatMicros(usage.usedMicros)} / {formatMicros(usage.capMicros)} (
          {ratio}%)
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
        <div
          className="h-full bg-ink transition-all"
          style={{ width: `${ratio}%` }}
        />
      </div>
      {usage.reservedMicros > 0 ? (
        <p className="text-caption text-muted">
          {formatMicros(usage.reservedMicros)} currently reserved by active
          runs.
        </p>
      ) : null}
    </div>
  )
}

export function OrganisationAgentAccessSection({
  settings,
  pending,
  onUpdate,
}: {
  settings: OrganisationAgentSettings
  pending: boolean
  onUpdate: (update: OrganisationAgentSettingsUpdate) => void
}) {
  const mode = effectiveAccessMode(settings)
  const locked = settings.strictLockdown === true
  const optedOut = settings.managedMatterOptOut === true

  return (
    <div className="flex flex-col gap-4 border-b border-line pb-6">
      <SectionHeading
        id="settings-agent-access-heading"
        level="h3"
        title="Access mode & EU sovereignty"
        description="Choose whether agent runs use Obiter Managed EU models, your organisation’s own provider key, or are disabled."
      />
      <SegmentedControl<AgentAccessMode>
        label="Agent access mode"
        value={mode}
        options={ACCESS_MODE_OPTIONS}
        onChange={(nextMode) => {
          if (pending || nextMode === mode) return
          if (locked && nextMode !== 'managed_eu') return
          onUpdate({ accessMode: nextMode })
        }}
      />
      {locked ? (
        <p className="text-caption text-muted">
          EU sovereign lockdown is active — external BYOK routes are blocked
          while lockdown is enabled.
        </p>
      ) : null}
      <Switch
        label="EU sovereign lockdown"
        checked={locked}
        disabled={pending}
        onCheckedChange={(checked) =>
          onUpdate(
            checked
              ? { strictLockdown: true, accessMode: 'managed_eu' }
              : { strictLockdown: false },
          )
        }
        className="self-start"
      >
        EU sovereign lockdown (Managed EU only)
      </Switch>
      {mode === 'managed_eu' ? (
        <Switch
          label="Opt out of sending matter documents to Managed EU"
          checked={optedOut}
          disabled={pending}
          onCheckedChange={(checked) =>
            onUpdate({ managedMatterOptOut: checked })
          }
          className="self-start"
        >
          Opt out of sending matter documents to Managed EU
        </Switch>
      ) : null}
      {settings.monthlyUsage ? (
        <MonthlyUsageCard usage={settings.monthlyUsage} />
      ) : null}
    </div>
  )
}

export function OrganisationAgentAccessReadOnly({
  settings,
  helper,
}: {
  settings: OrganisationAgentSettings
  helper: string
}) {
  const mode = effectiveAccessMode(settings)
  return (
    <>
      <ReadOnlyField
        label="Access mode"
        value={ACCESS_MODE_LABELS[mode]}
        helper={helper}
      />
      <ReadOnlyField
        label="EU sovereign lockdown"
        value={settings.strictLockdown ? 'Enabled (Managed EU only)' : 'Off'}
        helper={helper}
      />
      {mode === 'managed_eu' ? (
        <ReadOnlyField
          label="Managed EU matter document opt-out"
          value={settings.managedMatterOptOut ? 'Opted out' : 'Allowed'}
          helper={helper}
        />
      ) : null}
      {settings.monthlyUsage ? (
        <MonthlyUsageCard usage={settings.monthlyUsage} />
      ) : null}
    </>
  )
}
