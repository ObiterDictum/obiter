import { describe, expect, it } from 'bun:test'
import type {
  ApiErrorCode,
  EffectiveModuleAccess,
  MeResponse,
  ModuleDenialReason,
  ModuleId,
} from '@obiter/contracts'
import { ApiError } from './api'
import {
  buildPalette,
  flattenPalette,
  type PaletteRow,
} from './command-palette-rows'
import {
  describeModuleDenial,
  getModuleAccess,
  isModuleEnabled,
  isNavModuleEnabled,
  isSearchAccessible,
  moduleForNavId,
} from './entitlements'
import { MODULES, visibleModules } from './navigation'
import { classifyShellFailure } from './shell-states'

function makeMe(entitlements?: EffectiveModuleAccess[]): MeResponse {
  return {
    user: {
      id: 'usr_1',
      email: 'claire@harringtonvale.co.uk',
      name: 'Claire Bennett',
      role: 'member',
    },
    organisation: {
      id: 'org_1',
      name: 'Harrington Vale LLP',
      plan: 'modular',
    },
    ...(entitlements !== undefined ? { entitlements } : {}),
  }
}

function access(
  moduleId: ModuleId,
  enabled: boolean,
  reason: ModuleDenialReason = enabled ? 'ok' : 'module_not_enabled',
): EffectiveModuleAccess {
  return {
    moduleId,
    enabled,
    reason,
    capabilities: {},
  }
}

describe('entitlement helpers', () => {
  it('defaults to enabled for all modules when me or entitlements is omitted', () => {
    const legacyMe = makeMe()
    expect(isModuleEnabled(undefined, 'matters')).toBe(true)
    expect(isModuleEnabled(null, 'verify')).toBe(true)
    expect(isModuleEnabled(legacyMe, 'case_law')).toBe(true)
    expect(getModuleAccess(legacyMe, 'matters')).toBeNull()
    expect(isSearchAccessible(legacyMe)).toBe(true)
    expect(visibleModules(legacyMe).map((item) => item.id)).toEqual(
      MODULES.map((item) => item.id),
    )
  })

  it('reads explicit module access entries when entitlements are present', () => {
    const me = makeMe([
      access('matters', true),
      access('verify', false, 'license_required'),
    ])
    expect(isModuleEnabled(me, 'matters')).toBe(true)
    expect(isModuleEnabled(me, 'verify')).toBe(false)
    expect(isModuleEnabled(me, 'redact')).toBe(false)
    expect(getModuleAccess(me, 'verify')).toEqual(
      access('verify', false, 'license_required'),
    )
    expect(getModuleAccess(me, 'redact')).toBeNull()
  })

  it('treats search as accessible if either legislation or case_law is enabled', () => {
    expect(
      isSearchAccessible(
        makeMe([access('legislation', true), access('case_law', false)]),
      ),
    ).toBe(true)
    expect(
      isSearchAccessible(
        makeMe([access('legislation', false), access('case_law', true)]),
      ),
    ).toBe(true)
    expect(
      isSearchAccessible(
        makeMe([access('legislation', false), access('case_law', false)]),
      ),
    ).toBe(false)
  })

  it('maps navigation ids to their required module ids', () => {
    expect(moduleForNavId('home')).toEqual([])
    expect(moduleForNavId('matters')).toEqual(['matters'])
    expect(moduleForNavId('search')).toEqual(['legislation', 'case_law'])
    expect(moduleForNavId('map')).toEqual(['authority_map'])
    expect(moduleForNavId('verify')).toEqual(['verify'])
    expect(moduleForNavId('redact')).toEqual(['redact'])
    expect(moduleForNavId('playbooks')).toEqual(['playbooks'])
    expect(moduleForNavId('agent')).toEqual(['agent'])
  })

  it('filters visible modules while always keeping Home', () => {
    const me = makeMe([
      access('matters', true),
      access('legislation', true),
      access('case_law', false, 'license_required'),
      access('authority_map', false, 'license_required'),
      access('verify', false, 'module_not_enabled'),
      access('redact', true),
      access('agent', false, 'admin_denied'),
    ])
    expect(visibleModules(me).map((item) => item.id)).toEqual([
      'home',
      'matters',
      'search',
      'redact',
    ])
    expect(isNavModuleEnabled(me, 'home')).toBe(true)
    expect(isNavModuleEnabled(me, 'map')).toBe(false)
    expect(isNavModuleEnabled(me, 'agent')).toBe(false)
  })

  it('returns British English denial copy for every denial reason', () => {
    expect(describeModuleDenial('ok')).toBe('')
    expect(describeModuleDenial('module_not_enabled')).toContain('organisation')
    expect(describeModuleDenial('license_required')).toContain('licence')
    expect(describeModuleDenial('license_expired')).toContain('licence')
    expect(describeModuleDenial('admin_denied')).toContain('organisation')
    expect(describeModuleDenial('seat_limit_reached')).toContain('seat limit')
    expect(describeModuleDenial('quota_exceeded')).toContain('quota')
  })
})

describe('command palette entitlement filtering', () => {
  const sampleActions: PaletteRow[] = [
    {
      id: 'action-toggle-nav',
      label: 'Toggle sidebar',
      target: { kind: 'action', id: 'toggle-nav' },
    },
    {
      id: 'action-toggle-right-slot',
      label: 'Open Agent',
      target: { kind: 'action', id: 'toggle-right-slot' },
    },
    {
      id: 'action-settings-agent',
      label: 'Open agent settings',
      target: { kind: 'action', id: 'settings-agent' },
    },
    {
      id: 'run-verify',
      label: 'Run Verify',
      target: {
        kind: 'document',
        matterId: 'mtr_1',
        documentId: 'doc_1',
        verify: 'run',
      },
    },
  ]

  const baseInput = {
    matters: [
      {
        id: 'mtr_1',
        name: 'Smith v Jones',
        clientReference: 'SJ-1',
        updatedAt: '2026-10-05T09:00:00.000Z',
      },
    ],
    documents: [
      {
        documentId: 'doc_1',
        matterId: 'mtr_1',
        matterName: 'Smith v Jones',
        filename: 'Defence.docx',
        openedAt: '2026-10-06T09:00:00.000Z',
      },
    ],
    verificationRuns: [
      {
        id: 'vrun_1',
        matterId: 'mtr_1',
        documentId: 'doc_1',
        status: 'completed',
        createdAt: '2026-10-06T09:00:00.000Z',
      },
    ],
    redactionRuns: [
      {
        id: 'rrun_1',
        sourceFilename: 'Witness.pdf',
        matterName: 'Smith v Jones',
        updatedAt: '2026-10-06T09:00:00.000Z',
      },
    ],
    recentlyOpenedDocumentId: 'doc_1',
    currentMatterName: 'Smith v Jones',
    actions: sampleActions,
  }

  it('hides disabled module rows across recent, go-to, create, actions and search', () => {
    const restricted = makeMe([
      access('matters', false),
      access('legislation', false),
      access('case_law', false),
      access('verify', false),
      access('redact', false),
      access('agent', false),
    ])

    const emptyQueryRows = flattenPalette(
      buildPalette({ ...baseInput, query: '', me: restricted }),
    )
    expect(emptyQueryRows.map((row) => row.id)).toEqual(['action-toggle-nav'])

    const searchQueryGroups = buildPalette({
      ...baseInput,
      query: 'smith',
      me: restricted,
    })
    expect(searchQueryGroups).toEqual([])
  })

  it('keeps search row when legislation is enabled even if case_law is disabled', () => {
    const legislationOnly = makeMe([
      access('legislation', true),
      access('case_law', false, 'license_required'),
    ])
    const groups = buildPalette({
      ...baseInput,
      query: 'limitation',
      me: legislationOnly,
    })
    expect(groups.some((group) => group.id === 'law')).toBe(true)
  })
})

describe('classifyShellFailure entitlement codes', () => {
  it('classifies all entitlement, licence and quota refusals as forbidden', () => {
    const codes: ApiErrorCode[] = [
      'module_not_enabled',
      'module_access_denied',
      'license_verification_required',
      'license_expired',
      'seat_limit_reached',
      'quota_exceeded',
    ]
    for (const code of codes) {
      expect(
        classifyShellFailure(new ApiError(code, 'denied', 403, 'req_test')),
      ).toBe('forbidden')
    }
  })
})
