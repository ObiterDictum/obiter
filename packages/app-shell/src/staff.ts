import {
  keepPreviousData,
  queryOptions,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query'
import type { MutationOptions } from '@tanstack/react-query'
import { useToast } from '@obiter/ui'
import {
  staffQueueResponseSchema,
  staffDecisionsResponseSchema,
  staffOrganisationsResponseSchema,
  staffOverviewResponseSchema,
  staffUsageResponseSchema,
  staffFeedbackListResponseSchema,
  staffFeedbackHandledResponseSchema,
  staffBuzzResponseSchema,
  staffBuzzInviteResponseSchema,
  staffPromotionSchema,
  staffReleaseResponseSchema,
  type MeResponse,
  type StaffFeedbackHandledResponse,
  type StaffFeedbackListResponse,
  type StaffFeedbackQuery,
  type StaffBuzzKeyInput,
  type StaffBuzzInviteResponse,
  type StaffBuzzResponse,
  type StaffBuzzRole,
  type StaffPromoteInput,
  type StaffPromotion,
  type StaffReleaseResponse,
  staffDecisionResponseSchema,
  type StaffDecisionInput,
  type StaffDecisionResponse,
} from '@obiter/contracts'
import { apiFetch, ApiError } from './api'
import { useStaffStepUp } from './staff-step-up'

export function staffQueueQueryOptions() {
  return queryOptions({
    queryKey: ['staff', 'queue'],
    queryFn: async () =>
      staffQueueResponseSchema.parse(await apiFetch('/api/staff/access')),
  })
}
export function staffDecisionsQueryOptions() {
  return queryOptions({
    queryKey: ['staff', 'decisions'],
    queryFn: async () =>
      staffDecisionsResponseSchema.parse(
        await apiFetch('/api/staff/access/decisions'),
      ),
  })
}
export function staffOrganisationsQueryOptions() {
  return queryOptions({
    queryKey: ['staff', 'organisations'],
    queryFn: async () =>
      staffOrganisationsResponseSchema.parse(
        await apiFetch('/api/staff/organisations'),
      ),
  })
}

export function staffDecisionMutationOptions(): MutationOptions<
  StaffDecisionResponse,
  ApiError,
  StaffDecisionInput
> {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const stepUp = useStaffStepUp()
  return {
    mutationFn: async (input) =>
      staffDecisionResponseSchema.parse(
        await stepUp(() =>
          apiFetch('/api/staff/access/decisions', {
            method: 'POST',
            body: JSON.stringify(input),
          }),
        ),
      ),
    onSuccess: async (data, input) => {
      await queryClient.invalidateQueries({ queryKey: ['staff'] })
      toast({
        title:
          input.decision === 'approve' ? 'Access approved' : 'Access declined',
        description: `${data.count} request(s) updated.`,
      })
    },
  }
}

export function staffOverviewQueryOptions() {
  return queryOptions({
    queryKey: ['staff', 'overview'],
    queryFn: async () =>
      staffOverviewResponseSchema.parse(await apiFetch('/api/staff/overview')),
  })
}

export function staffUsageQueryOptions(weeks: number) {
  return queryOptions({
    queryKey: ['staff', 'usage', weeks],
    placeholderData: keepPreviousData,
    queryFn: async () =>
      staffUsageResponseSchema.parse(
        await apiFetch(`/api/staff/usage?weeks=${weeks}`),
      ),
  })
}

export function staffFeedbackQueryOptions(filters: StaffFeedbackQuery) {
  return queryOptions({
    queryKey: ['staff', 'feedback', filters.status, filters.kind ?? 'all'],
    queryFn: async () => {
      const params = new URLSearchParams({ status: filters.status })
      if (filters.kind) params.set('kind', filters.kind)
      return staffFeedbackListResponseSchema.parse(
        await apiFetch(`/api/staff/feedback?${params.toString()}`),
      )
    },
  })
}

export interface StaffFeedbackHandledVariables {
  id: string
  handled: boolean
}

export function staffFeedbackHandledMutationOptions(): MutationOptions<
  StaffFeedbackHandledResponse,
  ApiError,
  StaffFeedbackHandledVariables,
  { snapshots: [QueryKey, StaffFeedbackListResponse | undefined][] }
> {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const stepUp = useStaffStepUp()
  return {
    mutationFn: async (input) =>
      staffFeedbackHandledResponseSchema.parse(
        await stepUp(() =>
          apiFetch(`/api/staff/feedback/${input.id}/handled`, {
            method: 'POST',
            body: JSON.stringify({ handled: input.handled }),
          }),
        ),
      ),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: ['staff', 'feedback'] })
      const snapshots = queryClient.getQueriesData<StaffFeedbackListResponse>({
        queryKey: ['staff', 'feedback'],
      })
      const me = queryClient.getQueryData<MeResponse>(['current-user'])
      const handledByName = me?.user.name ?? null
      const handledAt = new Date().toISOString()
      for (const [key, data] of snapshots) {
        if (!data) continue
        const status = key[2]
        const next = {
          feedback: data.feedback.flatMap((item) => {
            if (item.id !== input.id) return [item]
            const visible = input.handled
              ? status === 'handled' || status === 'all'
              : status === 'open' || status === 'all'
            if (!visible) return []
            return [
              {
                ...item,
                handledAt: input.handled ? handledAt : null,
                handledByName: input.handled ? handledByName : null,
              },
            ]
          }),
        }
        queryClient.setQueryData(key, next)
      }
      return { snapshots }
    },
    onError: (_error, _input, context) => {
      for (const [key, data] of context?.snapshots ?? []) {
        if (data !== undefined) queryClient.setQueryData(key, data)
      }
      toast({
        title: 'Could not update feedback',
        description: 'Try again.',
        tone: 'danger',
      })
    },
    onSuccess: (_data, input) => {
      toast({
        title: input.handled ? 'Marked as handled' : 'Reopened',
        description: 'Feedback updated.',
        tone: 'success',
      })
      void queryClient.invalidateQueries({ queryKey: ['staff', 'feedback'] })
      void queryClient.invalidateQueries({ queryKey: ['staff', 'overview'] })
    },
  }
}

const STAFF_BUZZ_QUERY_KEY = ['staff', 'buzz'] as const

export function staffBuzzQueryOptions() {
  return queryOptions({
    queryKey: STAFF_BUZZ_QUERY_KEY,
    queryFn: async () =>
      staffBuzzResponseSchema.parse(await apiFetch('/api/staff/buzz')),
  })
}

export function staffBuzzInviteMutationOptions(): MutationOptions<
  StaffBuzzInviteResponse,
  ApiError,
  void
> {
  const stepUp = useStaffStepUp()
  return {
    mutationFn: async () =>
      staffBuzzInviteResponseSchema.parse(
        await stepUp(() =>
          apiFetch('/api/staff/buzz/invite', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
          }),
        ),
      ),
  }
}

export function staffBuzzKeyMutationOptions(): MutationOptions<
  StaffBuzzResponse,
  ApiError,
  StaffBuzzKeyInput
> {
  const queryClient = useQueryClient()
  const stepUp = useStaffStepUp()
  return {
    mutationFn: async (input) =>
      staffBuzzResponseSchema.parse(
        await stepUp(() =>
          apiFetch('/api/staff/buzz/key', {
            method: 'PUT',
            body: JSON.stringify(input),
          }),
        ),
      ),
    onSuccess: (data) => queryClient.setQueryData(STAFF_BUZZ_QUERY_KEY, data),
  }
}

export function staffBuzzUnlinkMutationOptions(): MutationOptions<
  StaffBuzzResponse,
  ApiError,
  void
> {
  const queryClient = useQueryClient()
  const stepUp = useStaffStepUp()
  return {
    mutationFn: async () =>
      staffBuzzResponseSchema.parse(
        await stepUp(() =>
          apiFetch('/api/staff/buzz/key', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
          }),
        ),
      ),
    onSuccess: (data) => queryClient.setQueryData(STAFF_BUZZ_QUERY_KEY, data),
  }
}

export interface StaffBuzzRolesVariables {
  userId: string
  roles: StaffBuzzRole[]
}

export function staffBuzzRolesMutationOptions(): MutationOptions<
  StaffBuzzResponse,
  ApiError,
  StaffBuzzRolesVariables
> {
  const queryClient = useQueryClient()
  const stepUp = useStaffStepUp()
  return {
    mutationFn: async (input) =>
      staffBuzzResponseSchema.parse(
        await stepUp(() =>
          apiFetch(`/api/staff/buzz/members/${input.userId}/roles`, {
            method: 'PUT',
            body: JSON.stringify({ roles: input.roles }),
          }),
        ),
      ),
    onSuccess: (data) => queryClient.setQueryData(STAFF_BUZZ_QUERY_KEY, data),
  }
}

export const STAFF_RELEASE_QUERY_KEY: QueryKey = ['staff', 'release']

export function staffReleaseQueryOptions() {
  return queryOptions({
    queryKey: STAFF_RELEASE_QUERY_KEY,
    retry: false,
    queryFn: async (): Promise<StaffReleaseResponse | null> => {
      try {
        return staffReleaseResponseSchema.parse(
          await apiFetch('/api/staff/release'),
        )
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null
        throw error
      }
    },
  })
}

export function staffPromotionQueryOptions(id: string | null) {
  return queryOptions({
    queryKey: ['staff', 'release', 'promotion', id],
    enabled: id !== null,
    refetchInterval: (query) => {
      const state = query.state.data?.state
      return state === 'done' || state === 'failed' ? false : 3000
    },
    queryFn: async (): Promise<StaffPromotion> =>
      staffPromotionSchema.parse(
        await apiFetch(
          `/api/staff/release/promotions/${encodeURIComponent(id ?? '')}`,
        ),
      ),
  })
}

export function staffPromoteMutationOptions(): MutationOptions<
  StaffPromotion,
  ApiError,
  StaffPromoteInput
> {
  const queryClient = useQueryClient()
  const stepUp = useStaffStepUp()
  return {
    mutationFn: async (input) =>
      staffPromotionSchema.parse(
        await stepUp(() =>
          apiFetch('/api/staff/release/promote', {
            method: 'POST',
            body: JSON.stringify(input),
          }),
        ),
      ),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: STAFF_RELEASE_QUERY_KEY }),
  }
}
