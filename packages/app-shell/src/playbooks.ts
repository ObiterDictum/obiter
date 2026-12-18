import {
  compilePlaybookResponseSchema,
  playbookDetailResponseSchema,
  playbookListResponseSchema,
  type CompilePlaybookRequest,
  type CompilePlaybookResponse,
  type PlaybookDetailResponse,
} from '@obiter/contracts'
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { apiFetch, apiFetchValidated, isApiNotFound } from './api'

export const playbooksKeys = {
  all: ['playbooks'] as const,
  detail: (playbookId: string) => ['playbooks', playbookId] as const,
}

export function playbooksListQueryOptions() {
  return queryOptions({
    queryKey: playbooksKeys.all,
    queryFn: () =>
      apiFetchValidated('/api/playbooks', playbookListResponseSchema),
  })
}

export function usePlaybooksList(enabled = true) {
  return useQuery({
    ...playbooksListQueryOptions(),
    enabled,
  })
}

export function playbookDetailQueryOptions(playbookId: string) {
  return queryOptions({
    queryKey: playbooksKeys.detail(playbookId),
    queryFn: () =>
      apiFetchValidated(
        `/api/playbooks/${encodeURIComponent(playbookId)}`,
        playbookDetailResponseSchema,
      ),
    retry: (count, error) => !isApiNotFound(error) && count < 1,
  })
}

export function usePlaybookDetail(playbookId: string | null) {
  return useQuery({
    ...playbookDetailQueryOptions(playbookId ?? ''),
    enabled: Boolean(playbookId),
  })
}

export function useCompilePlaybook() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CompilePlaybookRequest) =>
      apiFetchValidated(
        '/api/playbooks/compile',
        compilePlaybookResponseSchema,
        {
          method: 'POST',
          body: JSON.stringify(input),
        },
      ),
    onSuccess: (result: CompilePlaybookResponse) => {
      const detail: PlaybookDetailResponse = {
        playbook: result.playbook,
        rules: result.rules,
      }
      queryClient.setQueryData(playbooksKeys.detail(result.playbook.id), detail)
      void queryClient.invalidateQueries({ queryKey: playbooksKeys.all })
    },
  })
}

export function useDeletePlaybook() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (playbookId: string) =>
      apiFetch<void>(`/api/playbooks/${encodeURIComponent(playbookId)}`, {
        method: 'DELETE',
      }),
    onSuccess: (_data, playbookId) => {
      queryClient.removeQueries({ queryKey: playbooksKeys.detail(playbookId) })
      void queryClient.invalidateQueries({ queryKey: playbooksKeys.all })
    },
  })
}
