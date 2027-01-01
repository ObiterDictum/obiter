import '@obiter/test-dom'
import { afterEach, describe, expect, it } from 'bun:test'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type {
  OrganisationAgentSettings,
  OrganisationAgentSettingsUpdate,
} from '@obiter/contracts'
import { OrganisationAgentAccessSection } from './settings-agent-access'

const BASE: OrganisationAgentSettings = {
  accessMode: 'managed_eu',
  strictLockdown: false,
  managedMatterOptOut: false,
  monthlyUsage: {
    periodYm: '2026-12',
    usedMicros: 12_500_000,
    reservedMicros: 500_000,
    capMicros: 50_000_000,
  },
  matterTextToModel: false,
  model: null,
  keyLastFour: null,
  keySetAt: null,
  allowUserRoutes: false,
  userRoutesMatterText: false,
}

describe('OrganisationAgentAccessSection', () => {
  afterEach(() => {
    cleanup()
  })

  it('blocks switching away from Managed EU when strictLockdown is enabled', () => {
    const updates: OrganisationAgentSettingsUpdate[] = []
    render(
      <OrganisationAgentAccessSection
        settings={{ ...BASE, strictLockdown: true }}
        pending={false}
        onUpdate={(patch) => updates.push(patch)}
      />,
    )

    expect(screen.getByText(/EU sovereign lockdown is active/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'BYOK' }))
    expect(updates).toHaveLength(0)
  })
})
