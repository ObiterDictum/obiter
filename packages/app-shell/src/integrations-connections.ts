import {
  channelIdentityListResponseSchema,
  channelIdentityResponseSchema,
  integrationConnectionListResponseSchema,
  integrationConnectionResponseSchema,
  type ChannelIdentityListResponse,
  type CreateChannelIdentityRequest,
  type CreateIntegrationConnectionRequest,
  type IntegrationConnectionListResponse,
  type UpdateIntegrationPolicyRequest,
} from '@obiter/contracts'
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { apiFetch, apiFetchValidated, isApiNotFound } from './api'

const CONNECTIONS_PATH = '/api/integrations/connections'
const CHANNEL_IDENTITIES_PATH = '/api/integrations/channel-identities'

export const integrationConnectionsKeys = {
  all: ['integrations', 'connections'] as const,
  identities: ['integrations', 'channel-identities'] as const,
}

async function fetchIntegrationConnections(): Promise<IntegrationConnectionListResponse> {
  try {
    return await apiFetchValidated(
      CONNECTIONS_PATH,
      integrationConnectionListResponseSchema,
    )
  } catch (error) {
    if (isApiNotFound(error)) return { connections: [] }
    throw error
  }
}

async function fetchChannelIdentities(): Promise<ChannelIdentityListResponse> {
  try {
    return await apiFetchValidated(
      CHANNEL_IDENTITIES_PATH,
      channelIdentityListResponseSchema,
    )
  } catch (error) {
    if (isApiNotFound(error)) return { identities: [] }
    throw error
  }
}

export function integrationConnectionsQueryOptions() {
  return queryOptions({
    queryKey: integrationConnectionsKeys.all,
    queryFn: fetchIntegrationConnections,
    retry: (count, error) => !isApiNotFound(error) && count < 1,
  })
}

export function useIntegrationConnections(enabled = true) {
  return useQuery({
    ...integrationConnectionsQueryOptions(),
    enabled,
  })
}

export function useCreateIntegrationConnection() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateIntegrationConnectionRequest) =>
      apiFetchValidated(CONNECTIONS_PATH, integrationConnectionResponseSchema, {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: integrationConnectionsKeys.all,
      })
    },
  })
}

export function useUpdateIntegrationPolicy() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      connectionId,
      policy,
    }: {
      connectionId: string
      policy: UpdateIntegrationPolicyRequest
    }) =>
      apiFetchValidated(
        `${CONNECTIONS_PATH}/${encodeURIComponent(connectionId)}/policy`,
        integrationConnectionResponseSchema,
        {
          method: 'PATCH',
          body: JSON.stringify(policy),
        },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: integrationConnectionsKeys.all,
      })
    },
  })
}

export function useRevokeIntegrationConnection() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (connectionId: string) =>
      apiFetch<void>(
        `${CONNECTIONS_PATH}/${encodeURIComponent(connectionId)}`,
        {
          method: 'DELETE',
        },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: integrationConnectionsKeys.all,
      })
    },
  })
}

export function channelIdentitiesQueryOptions() {
  return queryOptions({
    queryKey: integrationConnectionsKeys.identities,
    queryFn: fetchChannelIdentities,
    retry: (count, error) => !isApiNotFound(error) && count < 1,
  })
}

export function useChannelIdentities(enabled = true) {
  return useQuery({
    ...channelIdentitiesQueryOptions(),
    enabled,
  })
}

export function useCreateChannelIdentity() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateChannelIdentityRequest) =>
      apiFetchValidated(
        CHANNEL_IDENTITIES_PATH,
        channelIdentityResponseSchema,
        {
          method: 'POST',
          body: JSON.stringify(input),
        },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: integrationConnectionsKeys.identities,
      })
    },
  })
}

export function useDeleteChannelIdentity() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (identityId: string) =>
      apiFetch<void>(
        `${CHANNEL_IDENTITIES_PATH}/${encodeURIComponent(identityId)}`,
        {
          method: 'DELETE',
        },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: integrationConnectionsKeys.identities,
      })
    },
  })
}
