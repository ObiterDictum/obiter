import {
  BookOpen,
  Folders,
  House,
  MagnifyingGlass,
  PencilSimple,
  ShareNetwork,
  ShieldCheck,
  Feather,
} from '@obiter/ui/icons/shell'
import type { MeResponse } from '@obiter/contracts'
import type { ReactNode } from 'react'
import { isNavModuleEnabled } from './entitlements'

export type ModuleId =
  | 'home'
  | 'search'
  | 'map'
  | 'matters'
  | 'verify'
  | 'redact'
  | 'playbooks'
  | 'agent'
export type ShellSection = ModuleId | 'settings' | 'other'

export interface ModuleItem {
  id: ModuleId
  label: string
  to: string
  icon: (props: {
    size?: number
    weight?: 'regular' | 'fill'
    className?: string
    'aria-hidden'?: boolean
  }) => ReactNode
}

function MapIcon({
  size,
  className,
  'aria-hidden': ariaHidden,
}: {
  size?: number
  weight?: 'regular' | 'fill'
  className?: string
  'aria-hidden'?: boolean
}) {
  return ShareNetwork({
    size,
    className,
    'aria-hidden': ariaHidden,
  })
}

function PlaybooksIcon({
  size,
  className,
  'aria-hidden': ariaHidden,
}: {
  size?: number
  weight?: 'regular' | 'fill'
  className?: string
  'aria-hidden'?: boolean
}) {
  return BookOpen({
    size,
    className,
    'aria-hidden': ariaHidden,
  })
}

export const MODULES: ModuleItem[] = [
  { id: 'home', label: 'Home', to: '/', icon: House },
  { id: 'matters', label: 'Matters', to: '/matters', icon: Folders },
  { id: 'search', label: 'Search', to: '/search', icon: MagnifyingGlass },
  { id: 'map', label: 'Map', to: '/map', icon: MapIcon },
  { id: 'verify', label: 'Verify', to: '/verify', icon: ShieldCheck },
  { id: 'redact', label: 'Redact', to: '/redact', icon: PencilSimple },
  {
    id: 'playbooks',
    label: 'Playbooks',
    to: '/playbooks',
    icon: PlaybooksIcon,
  },
  { id: 'agent', label: 'Agent', to: '/agent', icon: Feather },
]

export function visibleModules(
  me: MeResponse | null | undefined,
): ModuleItem[] {
  return MODULES.filter((module) => isNavModuleEnabled(me, module.id))
}

export function resolveSection(path: string): ShellSection {
  if (path === '/' || path === '/workspace') return 'home'
  if (
    path === '/search' ||
    path.startsWith('/case/') ||
    path.startsWith('/cases/') ||
    path.startsWith('/ln/')
  )
    return 'search'
  if (path === '/map' || path.startsWith('/map/')) return 'map'
  if (path === '/matters' || path.startsWith('/matters/')) return 'matters'
  if (path === '/verify' || path.startsWith('/verify/')) return 'verify'
  if (path === '/redact' || path.startsWith('/redact/')) return 'redact'
  if (path === '/playbooks' || path.startsWith('/playbooks/'))
    return 'playbooks'
  if (path === '/agent' || path.startsWith('/agent/')) return 'agent'
  if (path === '/settings' || path.startsWith('/settings/')) return 'settings'
  return 'other'
}

const SECTION_LABELS = {
  home: 'Home',
  search: 'Search',
  map: 'Authority map',
  matters: 'Matters',
  verify: 'Verify',
  redact: 'Redact',
  playbooks: 'Playbooks',
  agent: 'Agent',
  settings: 'Settings',
  other: 'Obiter',
} satisfies Record<ShellSection, string>

function sectionLabel(section: ShellSection): string {
  return SECTION_LABELS[section]
}

function sectionPath(section: ShellSection): string | null {
  return MODULES.find((module) => module.id === section)?.to ?? null
}

export function matterIdFromPath(path: string): string | null {
  return path.match(/^\/matters\/([^/]+)/)?.[1] ?? null
}

export function documentIdFromPath(path: string): string | null {
  return path.match(/^\/matters\/[^/]+\/documents\/([^/]+)/)?.[1] ?? null
}

export interface Crumb {
  label: string
  to?: string
}

export interface BreadcrumbOptions {
  settingsSection?: string
}

export function breadcrumbTrail(
  path: string,
  matterName: string | null,
  sourceTitle: string | null = null,
  options: BreadcrumbOptions = {},
): Crumb[] {
  const section = resolveSection(path)
  if (section === 'home') return [{ label: 'Home' }]
  if (section === 'settings') {
    const crumbs: Crumb[] = [{ label: 'Settings' }]
    if (options.settingsSection) crumbs.push({ label: options.settingsSection })
    return crumbs
  }

  const modulePath = sectionPath(section)
  const sectionCrumb: Crumb = modulePath
    ? { label: sectionLabel(section), to: modulePath }
    : { label: sectionLabel(section) }

  if (section === 'matters' && path !== '/matters') {
    return [sectionCrumb, { label: matterName ?? 'Matter' }]
  }
  if (section === 'other') return [{ label: 'Page not found' }]
  if (section === 'search' && path !== '/search' && sourceTitle) {
    return [
      { label: sectionLabel(section), to: modulePath ?? '/search' },
      { label: sourceTitle },
    ]
  }
  return [{ ...sectionCrumb, to: undefined }]
}

export function contentsPanelName(
  section: ShellSection,
  pathname: string,
): string | null {
  switch (section) {
    case 'agent':
      return 'conversations'
    case 'home':
      return null
    case 'matters':
      return matterIdFromPath(pathname) ? 'matter contents' : 'matters list'
    case 'search':
      return 'recent searches'
    case 'verify':
      return 'verify runs'
    case 'redact':
      return 'redaction runs'
    case 'settings':
      return 'settings sections'
    default:
      return null
  }
}
