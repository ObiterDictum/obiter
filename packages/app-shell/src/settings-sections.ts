import { useRouterState } from '@tanstack/react-router'
import type { MeResponse } from '@obiter/contracts'

const always = () => true
const inOrganisation = (me: MeResponse) => me.organisation !== null
const isOrganisationAdmin = (me: MeResponse) =>
  me.organisation !== null &&
  (me.user.role === 'owner' || me.user.role === 'admin')
const hasAgentEntitlement = (me: MeResponse) =>
  me.organisation !== null &&
  (me.entitlements === undefined ||
    me.entitlements.some(
      (entry) => entry.moduleId === 'agent' && entry.enabled,
    ))

export const SETTINGS_SECTIONS = [
  {
    id: 'account',
    label: 'Account',
    description:
      'Your name, sign-in email and the devices you are signed in on.',
    available: always,
  },
  {
    id: 'security',
    label: 'Security',
    description: 'Your password and two-factor authentication.',
    available: always,
  },
  {
    id: 'preferences',
    label: 'Preferences',
    description: 'Appearance and other choices kept on this device.',
    available: always,
  },
  {
    id: 'activity',
    label: 'My activity',
    description:
      'Your chronological activity history across web, desktop, Word add-in and agent surfaces.',
    available: always,
  },
  {
    id: 'organisation',
    label: 'Organisation',
    description:
      'The organisation you work in, your role and the update policy.',
    available: always,
  },
  {
    id: 'members',
    label: 'Members',
    description:
      'Who is in your organisation and the invitations you have sent.',
    available: inOrganisation,
  },
  {
    id: 'modules',
    label: 'Modules',
    description:
      'Which modules are enabled for your organisation and who can access them by default.',
    available: isOrganisationAdmin,
  },
  {
    id: 'audit-log',
    label: 'Audit log',
    description:
      'Chronological record of auditable actions across your organisation and CSV export.',
    available: isOrganisationAdmin,
  },
  {
    id: 'model-traces',
    label: 'Model traces',
    description:
      'Content-free ledger of every AI model call across Agent, Redact and Verify.',
    available: isOrganisationAdmin,
  },
  {
    id: 'integrations',
    label: 'Integrations',
    description:
      'Connect the tools your team already uses so the agent can work where you do.',
    available: hasAgentEntitlement,
  },
  {
    id: 'agent',
    label: 'Agent',
    description:
      "The model provider your organisation's agent uses and what it may send.",
    available: hasAgentEntitlement,
  },
] as const

export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]['id']

export function settingsSectionFrom(
  value: unknown,
  me: MeResponse | undefined,
): SettingsSectionId {
  return (
    SETTINGS_SECTIONS.find(
      (item) => item.id === value && (!me || item.available(me)),
    )?.id ?? 'account'
  )
}

export function validateSettingsSearch(search: Record<string, unknown>) {
  const section = SETTINGS_SECTIONS.find((item) => item.id === search.section)
  const integration =
    typeof search.integration === 'string' &&
    /^[a-z0-9-]{1,64}$/.test(search.integration)
      ? search.integration
      : undefined
  return {
    ...(section ? { section: section.id } : {}),
    ...(integration ? { integration } : {}),
  }
}

export function useSettingsSection(
  me: MeResponse | undefined,
): SettingsSectionId {
  return useRouterState({
    select: (state) =>
      settingsSectionFrom(
        new URLSearchParams(state.location.searchStr).get('section'),
        me,
      ),
  })
}
