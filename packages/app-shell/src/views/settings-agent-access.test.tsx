import '@obiter/test-dom'
import { afterEach, describe, expect, it } from 'bun:test'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type {
  OrganisationAgentSettings,
  OrganisationAgentSettingsUpdate,
} from '@obiter/contracts'
import {
  OrganisationAgentAccessReadOnly,
  OrganisationAgentAccessSection,
} from './settings-agent-access'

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

  it('surfaces accessMode, strictLockdown, managedMatterOptOut, and monthlyUsage for admins', () => {
    const updates: OrganisationAgentSettingsUpdate[] = []
    render(
      <OrganisationAgentAccessSection
        settings={BASE}
        pending={false}
        onUpdate={(patch) => updates.push(patch)}
      />,
    )

    expect(screen.getByTestId('agent-monthly-usage').textContent).toContain(
      '2026-12',
    )
    expect(screen.getByTestId('agent-monthly-usage').textContent).toContain(
      '$12.50 / $50.00 (26%)',
    )
    expect(screen.getByTestId('agent-monthly-usage').textContent).toContain(
      '$0.50 currently reserved by active runs.',
    )

    fireEvent.click(screen.getByRole('button', { name: 'BYOK' }))
    expect(updates[0]).toEqual({ accessMode: 'byok' })

    fireEvent.click(
      screen.getByRole('switch', { name: 'EU sovereign lockdown' }),
    )
    expect(updates[1]).toEqual({
      strictLockdown: true,
      accessMode: 'managed_eu',
    })

    fireEvent.click(
      screen.getByRole('switch', {
        name: 'Opt out of sending matter documents to Managed EU',
      }),
    )
    expect(updates[2]).toEqual({ managedMatterOptOut: true })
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

  it('renders read-only access and usage summary for non-admin members', () => {
    render(
      <dl>
        <OrganisationAgentAccessReadOnly
          settings={{
            ...BASE,
            strictLockdown: true,
            managedMatterOptOut: true,
          }}
          helper="Only an owner or admin can change this."
        />
      </dl>,
    )

    expect(screen.getByText('Managed EU')).toBeTruthy()
    expect(screen.getByText('Enabled (Managed EU only)')).toBeTruthy()
    expect(screen.getByText('Opted out')).toBeTruthy()
    expect(screen.getByTestId('agent-monthly-usage')).toBeTruthy()
  })
})
