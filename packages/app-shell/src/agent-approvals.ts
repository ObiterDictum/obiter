import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  agentApprovalDecisionRequestSchema,
  agentApprovalDecisionResponseSchema,
  agentApprovalDetailResponseSchema,
  type AgentApprovalDetailResponse,
} from '@obiter/contracts'
import { apiFetchValidated } from './api'
import { sessionKeys } from './agent-sessions'

export const agentApprovalKeys = {
  detail: (runId: string, approvalId: string) =>
    ['agent-approvals', runId, approvalId] as const,
}

export function agentApprovalQueryOptions(runId: string, approvalId: string) {
  return queryOptions({
    queryKey: agentApprovalKeys.detail(runId, approvalId),
    queryFn: () =>
      apiFetchValidated(
        `/api/agent-runs/${encodeURIComponent(runId)}/approvals/${encodeURIComponent(approvalId)}`,
        agentApprovalDetailResponseSchema,
      ),
    retry: false,
  })
}

export function useAgentApproval(
  runId: string,
  approvalId: string,
  enabled: boolean,
) {
  return useQuery({ ...agentApprovalQueryOptions(runId, approvalId), enabled })
}

export function useDecideAgentApproval(input: {
  runId: string
  approvalId: string
  sessionId?: string
  expectedPayloadSha256: string
}) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (decision: 'approve' | 'reject') =>
      apiFetchValidated(
        `/api/agent-runs/${encodeURIComponent(input.runId)}/approvals/${encodeURIComponent(input.approvalId)}/decision`,
        agentApprovalDecisionResponseSchema,
        {
          method: 'POST',
          body: JSON.stringify(
            agentApprovalDecisionRequestSchema.parse({
              decision,
              idempotencyKey: crypto.randomUUID(),
              expectedPayloadSha256: input.expectedPayloadSha256,
            }),
          ),
        },
      ),
    onSuccess: (result) => {
      queryClient.setQueryData<AgentApprovalDetailResponse>(
        agentApprovalKeys.detail(input.runId, input.approvalId),
        (previous) =>
          previous
            ? {
                approval: {
                  ...previous.approval,
                  status: result.status,
                  action: null,
                  expiresAt: null,
                  result:
                    result.status === 'approved'
                      ? previous.approval.result
                      : null,
                },
              }
            : previous,
      )
      void queryClient.invalidateQueries({
        queryKey: agentApprovalKeys.detail(input.runId, input.approvalId),
      })
      if (input.sessionId)
        void queryClient.invalidateQueries({
          queryKey: sessionKeys.detail(input.sessionId),
        })
    },
    onError: () => {
      void queryClient.invalidateQueries({
        queryKey: agentApprovalKeys.detail(input.runId, input.approvalId),
      })
      if (input.sessionId)
        void queryClient.invalidateQueries({
          queryKey: sessionKeys.detail(input.sessionId),
        })
    },
  })
}
