import { z } from 'zod'
import {
  effectiveModuleAccessSchema,
  memberModuleOverrideSchema,
  userLicenseStatusSchema,
} from './entitlements'
import { welcomeGuideStateSchema } from './welcome-guide'

export const userRoleSchema = z.enum(['owner', 'admin', 'member'])
export type UserRole = z.infer<typeof userRoleSchema>

export const organisationPlanSchema = z.enum([
  'private_beta',
  'modular',
  'custom',
  'suspended',
])
export type OrganisationPlan = z.infer<typeof organisationPlanSchema>

export const currentUserSchema = z.object({
  id: z.string().min(1),
  email: z.string().email(),
  name: z.string().min(1),
  role: userRoleSchema.nullable(),
})
export type CurrentUser = z.infer<typeof currentUserSchema>

export const currentOrganisationSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  plan: organisationPlanSchema,
})
export type CurrentOrganisation = z.infer<typeof currentOrganisationSchema>

export const meResponseSchema = z.object({
  welcomeGuide: welcomeGuideStateSchema.optional(),
  twoFactorEnabled: z.boolean().optional(),
  twoFactorEnabledAt: z
    .string()
    .datetime({ offset: true })
    .nullable()
    .optional(),
  license: userLicenseStatusSchema.optional(),
  entitlements: z.array(effectiveModuleAccessSchema).optional(),
  user: currentUserSchema,
  organisation: currentOrganisationSchema.nullable(),
})
export type MeResponse = z.infer<typeof meResponseSchema>

export const ORGANISATION_NAME_MAX_LENGTH = 120

export const PERSONAL_WORKSPACE_NAME = 'Personal workspace'

export const createOrganisationInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Organisation name is required.')
    .max(ORGANISATION_NAME_MAX_LENGTH, 'Organisation name is too long.'),
})
export type CreateOrganisationInput = z.infer<
  typeof createOrganisationInputSchema
>

export function displayNameField(label: string, maxLength: number) {
  return z
    .string()
    .transform((value) => value.replace(/\p{Cf}/gu, '').trim())
    .pipe(
      z
        .string()
        .min(1, `${label} is required.`)
        .max(maxLength, `${label} must be at most ${maxLength} characters.`),
    )
}

export const organisationNameFieldSchema = displayNameField(
  'Organisation name',
  ORGANISATION_NAME_MAX_LENGTH,
)

export function parseOrganisationName(
  rawName: unknown,
): { ok: true; name: string } | { ok: false; message: string } {
  if (typeof rawName !== 'string') {
    return { ok: false, message: 'Organisation name is required.' }
  }
  const parsed = organisationNameFieldSchema.safeParse(rawName)
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? 'Organisation name is required.',
    }
  }
  return { ok: true, name: parsed.data }
}

export const createOrganisationInviteInputSchema = z.object({
  email: z.string().trim().email().max(320),
  role: userRoleSchema,
  legalRoleAttested: z.boolean().default(false),
  modulePermissions: z.array(memberModuleOverrideSchema).optional(),
})
export type CreateOrganisationInviteInput = z.infer<
  typeof createOrganisationInviteInputSchema
>

export const acceptOrganisationInviteInputSchema = z.object({
  token: z.string().min(1),
})
export type AcceptOrganisationInviteInput = z.infer<
  typeof acceptOrganisationInviteInputSchema
>

export const organisationInviteAccountExistsInputSchema = z.object({
  token: z.string().min(1),
  email: z.string().trim().email().max(320),
})
export type OrganisationInviteAccountExistsInput = z.infer<
  typeof organisationInviteAccountExistsInputSchema
>

export const organisationInviteAccountExistsSchema = z.object({
  hasAccount: z.boolean(),
})
export type OrganisationInviteAccountExists = z.infer<
  typeof organisationInviteAccountExistsSchema
>

export const organisationInvitePreviewSchema = z.object({
  organisationName: z.string().min(1),
  invitedByName: z.string().min(1),
  invitedEmail: z.string().email().optional(),
  canRegister: z.boolean().optional(),
  hasAccount: z.boolean().optional(),
  matchesSessionEmail: z.boolean().optional(),
})
export type OrganisationInvitePreview = z.infer<
  typeof organisationInvitePreviewSchema
>

export const organisationInviteSchema = z.object({
  id: z.string().min(1),
  organisationId: z.string().min(1),
  email: z.string().email(),
  role: userRoleSchema,
  expiresAt: z.string().datetime({ offset: true }),
  createdBy: z.string().min(1),
  createdAt: z.string().datetime({ offset: true }),
})
export type OrganisationInvite = z.infer<typeof organisationInviteSchema>

export const organisationMemberSchema = z.object({
  id: z.string().min(1),
  email: z.string().email(),
  name: z.string().min(1),
  role: userRoleSchema,
  licenseStatus: userLicenseStatusSchema.optional(),
  moduleOverrides: z.array(memberModuleOverrideSchema).optional(),
})
export type OrganisationMember = z.infer<typeof organisationMemberSchema>

export const assignableMemberRoleSchema = z.enum(['admin', 'member'])
export type AssignableMemberRole = z.infer<typeof assignableMemberRoleSchema>

export const updateOrganisationMemberRoleInputSchema = z.object({
  role: assignableMemberRoleSchema,
})
export type UpdateOrganisationMemberRoleInput = z.infer<
  typeof updateOrganisationMemberRoleInputSchema
>

export const updateOrganisationMemberRoleResponseSchema = z.object({
  member: organisationMemberSchema,
})
export type UpdateOrganisationMemberRoleResponse = z.infer<
  typeof updateOrganisationMemberRoleResponseSchema
>

export const transferOrganisationOwnershipInputSchema = z.object({
  userId: z.string().min(1),
})
export type TransferOrganisationOwnershipInput = z.infer<
  typeof transferOrganisationOwnershipInputSchema
>

export const transferOrganisationOwnershipResponseSchema = z.object({
  ownerUserId: z.string().min(1),
})
export type TransferOrganisationOwnershipResponse = z.infer<
  typeof transferOrganisationOwnershipResponseSchema
>

export type AuthViewState =
  | { status: 'authenticated'; me: MeResponse }
  | { status: 'unauthenticated' }
  | { status: 'organisation_missing'; user: CurrentUser }
  | { status: 'organisation_inactive'; user: CurrentUser }
