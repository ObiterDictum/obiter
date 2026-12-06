import {
  useMutation,
  useQuery,
  useQueryClient,
  queryOptions,
} from '@tanstack/react-query'
import type {
  AssignableMemberRole,
  CreateOrganisationInviteInput,
  OrganisationInvite,
  OrganisationInviteAccountExists,
  OrganisationInvitePreview,
  OrganisationMember,
  RemoveOrganisationMemberRequest,
  TransferOrganisationOwnershipInput,
  UpdateOrganisationMemberRoleResponse,
} from '@obiter/contracts'
import { apiFetch, ApiError } from './api'
import { mattersKeys } from './matters'
import { useStaffStepUp } from './staff-step-up'

export const organisationMembershipKeys = {
  members: (organisationId: string) =>
    ['organisation-members', organisationId] as const,
  invites: (organisationId: string) =>
    ['organisation-invites', organisationId] as const,
  invitePreview: (token: string) => ['invite-preview', token] as const,
}

const INVITE_UNAVAILABLE_CODES = [
  'invite_not_found',
  'invite_expired',
  'invite_revoked',
  'invite_already_accepted',
] as const

export type InviteUnavailableCode = (typeof INVITE_UNAVAILABLE_CODES)[number]

export type InvitePreviewResult =
  | ({ ok: true } & OrganisationInvitePreview)
  | { ok: false; code: InviteUnavailableCode; message: string }

function isInviteUnavailableCode(code: string): code is InviteUnavailableCode {
  return INVITE_UNAVAILABLE_CODES.some((value) => value === code)
}

export function invitePreviewQueryOptions(token: string) {
  return queryOptions({
    queryKey: organisationMembershipKeys.invitePreview(token),
    queryFn: async (): Promise<InvitePreviewResult> => {
      try {
        const preview = await apiFetch<OrganisationInvitePreview>(
          `/api/invites/preview?token=${encodeURIComponent(token)}`,
        )
        return { ok: true, ...preview }
      } catch (caught) {
        if (
          caught instanceof ApiError &&
          isInviteUnavailableCode(caught.code)
        ) {
          return { ok: false, code: caught.code, message: caught.message }
        }
        throw caught
      }
    },
    retry: false,
    staleTime: 30_000,
  })
}

export function organisationMembersQueryOptions(organisationId: string) {
  return queryOptions({
    queryKey: organisationMembershipKeys.members(organisationId),
    queryFn: async () => {
      const response = await apiFetch<{ members: OrganisationMember[] }>(
        `/api/organisations/${organisationId}/members`,
      )
      return response.members
    },
  })
}

export async function checkInviteAccountExists(
  token: string,
  email: string,
): Promise<boolean | null> {
  try {
    const response = await apiFetch<OrganisationInviteAccountExists>(
      `/api/invites/account-exists?token=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`,
    )
    return response.hasAccount
  } catch {
    return null
  }
}

export function organisationInvitesQueryOptions(organisationId: string) {
  return queryOptions({
    queryKey: organisationMembershipKeys.invites(organisationId),
    queryFn: async () => {
      const response = await apiFetch<{ invites: OrganisationInvite[] }>(
        `/api/organisations/${organisationId}/invites`,
      )
      return response.invites
    },
  })
}

export function useOrganisationMembers(
  organisationId: string,
  options?: { enabled?: boolean },
) {
  return useQuery({
    ...organisationMembersQueryOptions(organisationId),
    enabled: options?.enabled ?? true,
  })
}

export function useOrganisationInvites(
  organisationId: string,
  options?: { enabled?: boolean },
) {
  return useQuery({
    ...organisationInvitesQueryOptions(organisationId),
    enabled: options?.enabled ?? true,
  })
}

export function useCreateOrganisationInvite(organisationId: string) {
  const queryClient = useQueryClient()
  const stepUp = useStaffStepUp()
  return useMutation({
    mutationFn: async (input: CreateOrganisationInviteInput) => {
      const response = await stepUp(() =>
        apiFetch<{ invite: OrganisationInvite }>(
          `/api/organisations/${organisationId}/invites`,
          {
            method: 'POST',
            body: JSON.stringify(input),
          },
        ),
      )
      return response.invite
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: organisationMembershipKeys.invites(organisationId),
      })
    },
  })
}

export function useRevokeOrganisationInvite(organisationId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (inviteId: string) => {
      await apiFetch(
        `/api/organisations/${organisationId}/invites/${inviteId}`,
        { method: 'DELETE' },
      )
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: organisationMembershipKeys.invites(organisationId),
      })
    },
  })
}

export function useRemoveOrganisationMember(organisationId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      userId,
      ...input
    }: RemoveOrganisationMemberRequest & { userId: string }) => {
      await apiFetch(`/api/organisations/${organisationId}/members/${userId}`, {
        method: 'DELETE',
        body: JSON.stringify(input),
      })
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: mattersKeys.all })
      void queryClient.invalidateQueries({ queryKey: ['matter-shares'] })
      void queryClient.invalidateQueries({
        queryKey: ['member-owned-matters', organisationId],
      })
      void queryClient.invalidateQueries({
        queryKey: organisationMembershipKeys.members(organisationId),
      })
    },
  })
}

function invalidateMembership(
  queryClient: ReturnType<typeof useQueryClient>,
  organisationId: string,
) {
  void queryClient.invalidateQueries({ queryKey: mattersKeys.all })
  void queryClient.invalidateQueries({ queryKey: ['matter-shares'] })
  void queryClient.invalidateQueries({
    queryKey: ['member-owned-matters', organisationId],
  })
  void queryClient.invalidateQueries({
    queryKey: organisationMembershipKeys.members(organisationId),
  })
  void queryClient.invalidateQueries({ queryKey: ['current-user'] })
}

export function useUpdateOrganisationMemberRole(organisationId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      userId,
      role,
    }: {
      userId: string
      role: AssignableMemberRole
    }) => {
      const response = await apiFetch<UpdateOrganisationMemberRoleResponse>(
        `/api/organisations/${organisationId}/members/${userId}`,
        { method: 'PATCH', body: JSON.stringify({ role }) },
      )
      return response.member
    },
    onSuccess: () => invalidateMembership(queryClient, organisationId),
  })
}

export function useTransferOrganisationOwnership(organisationId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: TransferOrganisationOwnershipInput) => {
      const response = await apiFetch<{ ownerUserId: string }>(
        `/api/organisations/${organisationId}/transfer-ownership`,
        { method: 'POST', body: JSON.stringify(input) },
      )
      return response.ownerUserId
    },
    onSuccess: () => invalidateMembership(queryClient, organisationId),
  })
}

export function useLeaveOrganisation(organisationId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: RemoveOrganisationMemberRequest) => {
      await apiFetch(`/api/organisations/${organisationId}/leave`, {
        method: 'POST',
        body: JSON.stringify(input),
      })
    },
    onSuccess: () => {
      invalidateMembership(queryClient, organisationId)
      void queryClient.invalidateQueries({ queryKey: ['current-user'] })
    },
  })
}
