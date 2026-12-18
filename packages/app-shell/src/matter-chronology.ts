import {
  extractMatterChronologyResponseSchema,
  matterChronologyEventResponseSchema,
  matterChronologyResponseSchema,
  matterEntityResponseSchema,
  type CreateMatterChronologyEventRequest,
  type CreateMatterEntityRequest,
} from '@obiter/contracts'
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { apiFetch, apiFetchValidated, isApiNotFound } from './api'

export const matterChronologyKeys = {
  byMatter: (matterId: string) => ['matter-chronology', matterId] as const,
}

export function matterChronologyQueryOptions(matterId: string) {
  return queryOptions({
    queryKey: matterChronologyKeys.byMatter(matterId),
    queryFn: () =>
      apiFetchValidated(
        `/api/matters/${encodeURIComponent(matterId)}/chronology`,
        matterChronologyResponseSchema,
      ),
    retry: (count, error) => !isApiNotFound(error) && count < 1,
  })
}

export function useMatterChronology(matterId: string) {
  return useQuery(matterChronologyQueryOptions(matterId))
}

export function useExtractMatterChronology(matterId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () =>
      apiFetchValidated(
        `/api/matters/${encodeURIComponent(matterId)}/chronology/extract`,
        extractMatterChronologyResponseSchema,
        { method: 'POST' },
      ),
    onSuccess: (data) => {
      client.setQueryData(matterChronologyKeys.byMatter(matterId), {
        events: data.events,
        entities: data.entities,
      })
    },
  })
}

export function useCreateMatterChronologyEvent(matterId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateMatterChronologyEventRequest) =>
      apiFetchValidated(
        `/api/matters/${encodeURIComponent(matterId)}/chronology/events`,
        matterChronologyEventResponseSchema,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      ),
    onSuccess: () => {
      void client.invalidateQueries({
        queryKey: matterChronologyKeys.byMatter(matterId),
      })
    },
  })
}

export function useDeleteMatterChronologyEvent(matterId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (eventId: string) =>
      apiFetch<{ deleted: boolean }>(
        `/api/matters/${encodeURIComponent(matterId)}/chronology/events/${encodeURIComponent(eventId)}`,
        { method: 'DELETE' },
      ),
    onSuccess: () => {
      void client.invalidateQueries({
        queryKey: matterChronologyKeys.byMatter(matterId),
      })
    },
  })
}

export function useCreateMatterEntity(matterId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateMatterEntityRequest) =>
      apiFetchValidated(
        `/api/matters/${encodeURIComponent(matterId)}/chronology/entities`,
        matterEntityResponseSchema,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      ),
    onSuccess: () => {
      void client.invalidateQueries({
        queryKey: matterChronologyKeys.byMatter(matterId),
      })
    },
  })
}

export function useDeleteMatterEntity(matterId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (entityId: string) =>
      apiFetch<{ deleted: boolean }>(
        `/api/matters/${encodeURIComponent(matterId)}/chronology/entities/${encodeURIComponent(entityId)}`,
        { method: 'DELETE' },
      ),
    onSuccess: () => {
      void client.invalidateQueries({
        queryKey: matterChronologyKeys.byMatter(matterId),
      })
    },
  })
}
