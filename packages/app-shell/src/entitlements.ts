import type {
  EffectiveModuleAccess,
  MeResponse,
  ModuleDenialReason,
  ModuleId,
} from '@obiter/contracts'

export type NavModuleId =
  | 'home'
  | 'search'
  | 'map'
  | 'matters'
  | 'verify'
  | 'redact'
  | 'playbooks'
  | 'agent'

export function getModuleAccess(
  me: MeResponse | null | undefined,
  moduleId: ModuleId,
): EffectiveModuleAccess | null {
  const entitlements = me?.entitlements
  if (!entitlements) return null
  return entitlements.find((entry) => entry.moduleId === moduleId) ?? null
}

export function isModuleEnabled(
  me: MeResponse | null | undefined,
  moduleId: ModuleId,
): boolean {
  const entitlements = me?.entitlements
  if (entitlements === undefined) return true
  const entry = entitlements.find((item) => item.moduleId === moduleId)
  return Boolean(entry?.enabled)
}

export function isSearchAccessible(me: MeResponse | null | undefined): boolean {
  return isModuleEnabled(me, 'legislation') || isModuleEnabled(me, 'case_law')
}

const NAV_MODULE_REQUIREMENTS = {
  home: [],
  matters: ['matters'],
  search: ['legislation', 'case_law'],
  map: ['authority_map'],
  verify: ['verify'],
  redact: ['redact'],
  playbooks: ['playbooks'],
  agent: ['agent'],
} satisfies Record<NavModuleId, readonly ModuleId[]>

export function moduleForNavId(navId: NavModuleId): readonly ModuleId[] {
  return NAV_MODULE_REQUIREMENTS[navId]
}

export function isNavModuleEnabled(
  me: MeResponse | null | undefined,
  navId: NavModuleId,
): boolean {
  const required = moduleForNavId(navId)
  if (required.length === 0) return true
  return required.some((moduleId) => isModuleEnabled(me, moduleId))
}

export function describeModuleDenial(reason: ModuleDenialReason): string {
  switch (reason) {
    case 'ok':
      return ''
    case 'module_not_enabled':
      return 'This module is not enabled for your organisation.'
    case 'license_required':
      return 'This module requires a verified legal licence.'
    case 'license_expired':
      return 'Your legal licence has expired. Renew your verification to restore access.'
    case 'admin_denied':
      return 'An organisation administrator has restricted your access to this module.'
    case 'seat_limit_reached':
      return 'Your organisation has reached its seat limit for this module.'
    case 'quota_exceeded':
      return 'Your organisation has reached its usage quota for this module.'
    default: {
      const unhandled: never = reason
      throw new Error(`Unknown module denial reason: ${String(unhandled)}`)
    }
  }
}
