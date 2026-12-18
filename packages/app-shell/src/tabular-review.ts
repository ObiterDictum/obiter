import {
  runTabularMatrixResponseSchema,
  tabularMatrixDetailResponseSchema,
  tabularMatrixListResponseSchema,
  type CreateTabularMatrixRequest,
  type RunTabularMatrixResponse,
  type TabularMatrixDetailResponse,
} from '@obiter/contracts'
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { apiFetch, apiFetchValidated, isApiNotFound } from './api'

export const tabularReviewKeys = {
  byMatter: (matterId: string) => ['tabular-review', matterId] as const,
  detail: (matterId: string, matrixId: string) =>
    ['tabular-review', matterId, matrixId] as const,
}

export function tabularMatricesListQueryOptions(matterId: string) {
  return queryOptions({
    queryKey: tabularReviewKeys.byMatter(matterId),
    queryFn: () =>
      apiFetchValidated(
        `/api/matters/${encodeURIComponent(matterId)}/tabular-reviews`,
        tabularMatrixListResponseSchema,
      ),
    retry: (count, error) => !isApiNotFound(error) && count < 1,
  })
}

export function useTabularMatricesList(matterId: string, enabled = true) {
  return useQuery({
    ...tabularMatricesListQueryOptions(matterId),
    enabled,
  })
}

export function tabularMatrixDetailQueryOptions(
  matterId: string,
  matrixId: string,
) {
  return queryOptions({
    queryKey: tabularReviewKeys.detail(matterId, matrixId),
    queryFn: () =>
      apiFetchValidated(
        `/api/matters/${encodeURIComponent(matterId)}/tabular-reviews/${encodeURIComponent(matrixId)}`,
        tabularMatrixDetailResponseSchema,
      ),
    retry: (count, error) => !isApiNotFound(error) && count < 1,
  })
}

export function useTabularMatrixDetail(
  matterId: string,
  matrixId: string | null,
  enabled = true,
) {
  return useQuery({
    ...tabularMatrixDetailQueryOptions(matterId, matrixId ?? ''),
    enabled: enabled && Boolean(matrixId),
  })
}

export function useCreateTabularMatrix(matterId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateTabularMatrixRequest) =>
      apiFetchValidated(
        `/api/matters/${encodeURIComponent(matterId)}/tabular-reviews`,
        tabularMatrixDetailResponseSchema,
        {
          method: 'POST',
          body: JSON.stringify(input),
        },
      ),
    onSuccess: (result: TabularMatrixDetailResponse) => {
      queryClient.setQueryData(
        tabularReviewKeys.detail(matterId, result.matrix.id),
        result,
      )
      void queryClient.invalidateQueries({
        queryKey: tabularReviewKeys.byMatter(matterId),
      })
    },
  })
}

export function useRunTabularMatrix(matterId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (matrixId: string) =>
      apiFetchValidated(
        `/api/matters/${encodeURIComponent(matterId)}/tabular-reviews/${encodeURIComponent(matrixId)}/run`,
        runTabularMatrixResponseSchema,
        { method: 'POST' },
      ),
    onSuccess: (result: RunTabularMatrixResponse) => {
      const detail: TabularMatrixDetailResponse = {
        matrix: result.matrix,
        cells: result.cells,
      }
      queryClient.setQueryData(
        tabularReviewKeys.detail(matterId, result.matrix.id),
        detail,
      )
      void queryClient.invalidateQueries({
        queryKey: tabularReviewKeys.byMatter(matterId),
      })
    },
  })
}

export function useDeleteTabularMatrix(matterId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (matrixId: string) =>
      apiFetch<{ deleted: boolean }>(
        `/api/matters/${encodeURIComponent(matterId)}/tabular-reviews/${encodeURIComponent(matrixId)}`,
        { method: 'DELETE' },
      ),
    onSuccess: (_data, matrixId) => {
      queryClient.removeQueries({
        queryKey: tabularReviewKeys.detail(matterId, matrixId),
      })
      void queryClient.invalidateQueries({
        queryKey: tabularReviewKeys.byMatter(matterId),
      })
    },
  })
}
