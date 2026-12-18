import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  conflictCheckResponseSchema,
  createEthicalWallResponseSchema,
  ethicalWallListResponseSchema,
  liftEthicalWallResponseSchema,
  type ConflictCheckRequest,
  type CreateEthicalWallRequest,
  type LiftEthicalWallRequest,
} from '@obiter/contracts'
import { apiFetchValidated } from './api'

const ethicalWallsKeys = {
  forMatter: (matterId: string) => ['matter-ethical-walls', matterId] as const,
}

function matterEthicalWallsQueryOptions(matterId: string) {
  return queryOptions({
    queryKey: ethicalWallsKeys.forMatter(matterId),
    queryFn: () =>
      apiFetchValidated(
        `/api/matters/${matterId}/ethical-walls`,
        ethicalWallListResponseSchema,
      ),
    staleTime: 30_000,
  })
}

export function useMatterEthicalWalls(
  matterId: string,
  options?: { enabled?: boolean },
) {
  return useQuery({
    ...matterEthicalWallsQueryOptions(matterId),
    enabled: options?.enabled ?? true,
  })
}

export function useCreateEthicalWall(matterId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateEthicalWallRequest) =>
      apiFetchValidated(
        `/api/matters/${matterId}/ethical-walls`,
        createEthicalWallResponseSchema,
        {
          method: 'POST',
          body: JSON.stringify(input),
        },
      ),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: ethicalWallsKeys.forMatter(matterId),
        }),
        queryClient.invalidateQueries({
          queryKey: ['matter-shares', matterId],
        }),
      ]),
  })
}

export function useLiftEthicalWall(matterId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { wallId: string } & LiftEthicalWallRequest) =>
      apiFetchValidated(
        `/api/matters/${matterId}/ethical-walls/${input.wallId}/lift`,
        liftEthicalWallResponseSchema,
        {
          method: 'POST',
          body: JSON.stringify({ reason: input.reason }),
        },
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ethicalWallsKeys.forMatter(matterId),
      }),
  })
}

export function useConflictCheck() {
  return useMutation({
    mutationFn: (input: ConflictCheckRequest) =>
      apiFetchValidated(
        '/api/organisations/current/conflict-check',
        conflictCheckResponseSchema,
        {
          method: 'POST',
          body: JSON.stringify(input),
        },
      ),
  })
}
