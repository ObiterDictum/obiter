import { z } from 'zod'

export const MODULE_IDS = [
  'matters',
  'word_addin',
  'inbox',
  'legislation',
  'case_law',
  'authority_map',
  'verify',
  'redact',
  'agent',
  'playbooks',
  'tabular_review',
] as const

export const moduleIdSchema = z.enum(MODULE_IDS)
export type ModuleId = z.infer<typeof moduleIdSchema>

export const LICENSE_BOUND_MODULE_IDS = [
  'case_law',
  'authority_map',
  'verify',
] as const satisfies readonly ModuleId[]

export const moduleInstallStatusSchema = z.enum([
  'active',
  'trialing',
  'past_due',
  'grace',
  'disabled',
])
export type ModuleInstallStatus = z.infer<typeof moduleInstallStatusSchema>

export const moduleInstallSourceSchema = z.enum([
  'beta_grant',
  'stripe',
  'staff_override',
  'self_serve',
])
export type ModuleInstallSource = z.infer<typeof moduleInstallSourceSchema>

export const defaultMemberAccessSchema = z.enum(['allow', 'deny'])
export type DefaultMemberAccess = z.infer<typeof defaultMemberAccessSchema>

export const memberModuleEffectSchema = z.enum(['allow', 'deny', 'inherit'])
export type MemberModuleEffect = z.infer<typeof memberModuleEffectSchema>

export const userLicenseCategorySchema = z.enum([
  'legal_professional',
  'law_student',
  'academic_researcher',
])
export type UserLicenseCategory = z.infer<typeof userLicenseCategorySchema>

export const userLicenseStatusKindSchema = z.enum([
  'verified',
  'pending',
  'expired',
  'revoked',
  'unverified',
])
export type UserLicenseStatusKind = z.infer<typeof userLicenseStatusKindSchema>

export const userLicenseStatusSchema = z
  .object({
    category: userLicenseCategorySchema.nullable(),
    status: userLicenseStatusKindSchema,
    verifiedAt: z.string().datetime({ offset: true }).nullable(),
    expiresAt: z.string().datetime({ offset: true }).nullable(),
  })
  .strict()
export type UserLicenseStatus = z.infer<typeof userLicenseStatusSchema>

export const moduleDenialReasonSchema = z.enum([
  'ok',
  'module_not_enabled',
  'license_required',
  'license_expired',
  'admin_denied',
  'seat_limit_reached',
  'quota_exceeded',
])
export type ModuleDenialReason = z.infer<typeof moduleDenialReasonSchema>

export const moduleCapabilitiesSchema = z.record(
  z.string().min(1).max(64),
  z.boolean(),
)
export type ModuleCapabilities = z.infer<typeof moduleCapabilitiesSchema>

export const organisationModuleSchema = z
  .object({
    moduleId: moduleIdSchema,
    status: moduleInstallStatusSchema,
    source: moduleInstallSourceSchema,
    defaultMemberAccess: defaultMemberAccessSchema,
    seatLimit: z.number().int().positive().nullable(),
    seatsUsed: z.number().int().nonnegative(),
    trialEndsAt: z.string().datetime({ offset: true }).nullable(),
    graceEndsAt: z.string().datetime({ offset: true }).nullable(),
  })
  .strict()
export type OrganisationModule = z.infer<typeof organisationModuleSchema>

export const effectiveModuleAccessSchema = z
  .object({
    moduleId: moduleIdSchema,
    enabled: z.boolean(),
    reason: moduleDenialReasonSchema,
    capabilities: moduleCapabilitiesSchema,
  })
  .strict()
export type EffectiveModuleAccess = z.infer<typeof effectiveModuleAccessSchema>

export const memberModuleOverrideSchema = z
  .object({
    moduleId: moduleIdSchema,
    effect: memberModuleEffectSchema,
    capabilities: moduleCapabilitiesSchema.optional(),
  })
  .strict()
export type MemberModuleOverride = z.infer<typeof memberModuleOverrideSchema>

export const organisationModuleUpdateInputSchema = z
  .object({
    enabled: z.boolean().optional(),
    defaultMemberAccess: defaultMemberAccessSchema.optional(),
  })
  .strict()
  .refine(
    (input) =>
      input.enabled !== undefined || input.defaultMemberAccess !== undefined,
    'At least one module setting must be provided.',
  )
export type OrganisationModuleUpdateInput = z.infer<
  typeof organisationModuleUpdateInputSchema
>

export const memberModulePermissionUpdateInputSchema = z
  .object({
    effect: memberModuleEffectSchema,
    capabilities: moduleCapabilitiesSchema.optional(),
  })
  .strict()
export type MemberModulePermissionUpdateInput = z.infer<
  typeof memberModulePermissionUpdateInputSchema
>

export const organisationModulesListResponseSchema = z
  .object({
    modules: z.array(organisationModuleSchema),
  })
  .strict()
export type OrganisationModulesListResponse = z.infer<
  typeof organisationModulesListResponseSchema
>

export const memberModulePermissionsResponseSchema = z
  .object({
    userId: z.string().min(1),
    overrides: z.array(memberModuleOverrideSchema),
  })
  .strict()
export type MemberModulePermissionsResponse = z.infer<
  typeof memberModulePermissionsResponseSchema
>
