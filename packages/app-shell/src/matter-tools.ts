import {
  matterExportPackResponseSchema,
  matterTimeTrailResponseSchema,
} from '@obiter/contracts'
import { queryOptions, useMutation, useQuery } from '@tanstack/react-query'
import { apiFetchValidated, isApiNotFound } from './api'

export const matterToolsKeys = {
  timeTrail: (matterId: string) => ['matter-time-trail', matterId] as const,
}

export function matterTimeTrailQueryOptions(matterId: string) {
  return queryOptions({
    queryKey: matterToolsKeys.timeTrail(matterId),
    queryFn: () =>
      apiFetchValidated(
        `/api/matters/${encodeURIComponent(matterId)}/time-trail`,
        matterTimeTrailResponseSchema,
      ),
    retry: (count, error) => !isApiNotFound(error) && count < 1,
  })
}

export function useMatterTimeTrail(matterId: string, enabled: boolean) {
  return useQuery({
    ...matterTimeTrailQueryOptions(matterId),
    enabled,
  })
}

export function useGenerateMatterExportPack(matterId: string) {
  return useMutation({
    mutationFn: () =>
      apiFetchValidated(
        `/api/matters/${encodeURIComponent(matterId)}/export-pack`,
        matterExportPackResponseSchema,
        { method: 'POST' },
      ),
  })
}
