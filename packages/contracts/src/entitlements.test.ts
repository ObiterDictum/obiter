import { describe, expect, it } from 'bun:test'
import {
  LICENSE_BOUND_MODULE_IDS,
  MODULE_IDS,
  createOrganisationInviteInputSchema,
  effectiveModuleAccessSchema,
  meResponseSchema,
  memberModulePermissionUpdateInputSchema,
  organisationMemberSchema,
  organisationModuleSchema,
  organisationModuleUpdateInputSchema,
  organisationPlanSchema,
} from './index'

describe('entitlements contracts', () => {
  it('includes all canonical modules and marks license-bound modules', () => {
    expect(MODULE_IDS).toContain('matters')
    expect(MODULE_IDS).toContain('case_law')
    expect(MODULE_IDS).toContain('word_addin')
    expect(MODULE_IDS).toContain('inbox')
    expect(LICENSE_BOUND_MODULE_IDS).toEqual([
      'case_law',
      'authority_map',
      'verify',
    ])
  })

  it('validates organisation module and effective access records strictly', () => {
    const mod = organisationModuleSchema.parse({
      moduleId: 'case_law',
      status: 'active',
      source: 'beta_grant',
      defaultMemberAccess: 'allow',
      seatLimit: 10,
      seatsUsed: 3,
      trialEndsAt: null,
      graceEndsAt: null,
    })
    expect(mod.moduleId).toBe('case_law')

    const access = effectiveModuleAccessSchema.parse({
      moduleId: 'case_law',
      enabled: false,
      reason: 'license_required',
      capabilities: { 'case_law.read': false },
    })
    expect(access.enabled).toBe(false)
    expect(access.reason).toBe('license_required')
  })

  it('rejects empty organisation module updates and unknown fields', () => {
    expect(organisationModuleUpdateInputSchema.safeParse({}).success).toBe(
      false,
    )
    expect(
      organisationModuleUpdateInputSchema.safeParse({
        enabled: true,
        unexpected: 1,
      }).success,
    ).toBe(false)
    expect(
      organisationModuleUpdateInputSchema.safeParse({
        defaultMemberAccess: 'deny',
      }).success,
    ).toBe(true)
  })

  it('validates member module permission updates', () => {
    expect(
      memberModulePermissionUpdateInputSchema.parse({
        effect: 'deny',
        capabilities: { 'agent.matter_text': false },
      }),
    ).toEqual({
      effect: 'deny',
      capabilities: { 'agent.matter_text': false },
    })
  })

  it('keeps meResponse, invites, and members backwards-compatible and additive', () => {
    expect(organisationPlanSchema.parse('private_beta')).toBe('private_beta')
    expect(organisationPlanSchema.parse('modular')).toBe('modular')

    const legacyMe = meResponseSchema.parse({
      user: {
        id: 'u_1',
        email: 'lawyer@example.co.uk',
        name: 'A. Lawyer',
        role: 'owner',
      },
      organisation: {
        id: 'org_1',
        name: 'Example LLP',
        plan: 'private_beta',
      },
    })
    expect(legacyMe.entitlements).toBeUndefined()
    expect(legacyMe.organisation?.requireSafeEgress).toBeUndefined()
    expect(
      meResponseSchema.parse({
        user: {
          id: 'u_1',
          email: 'lawyer@example.co.uk',
          name: 'A. Lawyer',
          role: 'owner',
        },
        organisation: {
          id: 'org_1',
          name: 'Example LLP',
          plan: 'private_beta',
          requireSafeEgress: true,
        },
      }).organisation?.requireSafeEgress,
    ).toBe(true)
    expect(
      meResponseSchema.safeParse({
        user: {
          id: 'u_1',
          email: 'lawyer@example.co.uk',
          name: 'A. Lawyer',
          role: 'owner',
        },
        organisation: {
          id: 'org_1',
          name: 'Example LLP',
          plan: 'private_beta',
          requireSafeEgress: 'yes',
        },
      }).success,
    ).toBe(false)

    const modularMe = meResponseSchema.parse({
      user: {
        id: 'u_1',
        email: 'lawyer@example.co.uk',
        name: 'A. Lawyer',
        role: 'owner',
      },
      organisation: {
        id: 'org_1',
        name: 'Example LLP',
        plan: 'modular',
      },
      license: {
        category: 'legal_professional',
        status: 'verified',
        verifiedAt: '2026-01-10T10:00:00Z',
        expiresAt: '2027-01-10T10:00:00Z',
      },
      entitlements: [
        {
          moduleId: 'redact',
          enabled: true,
          reason: 'ok',
          capabilities: {},
        },
      ],
    })
    expect(modularMe.entitlements).toHaveLength(1)

    const supportInvite = createOrganisationInviteInputSchema.parse({
      email: 'ops@example.co.uk',
      role: 'member',
      modulePermissions: [{ moduleId: 'redact', effect: 'allow' }],
    })
    expect(supportInvite.legalRoleAttested).toBe(false)

    const member = organisationMemberSchema.parse({
      id: 'u_2',
      email: 'ops@example.co.uk',
      name: 'Support Staff',
      role: 'member',
      licenseStatus: {
        category: null,
        status: 'unverified',
        verifiedAt: null,
        expiresAt: null,
      },
      moduleOverrides: [{ moduleId: 'case_law', effect: 'deny' }],
    })
    expect(member.moduleOverrides).toHaveLength(1)
  })
})
