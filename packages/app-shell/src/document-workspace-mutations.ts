import {
  documentEditBatches,
  documentVersionRestoreResponseSchema,
} from '@obiter/contracts'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type {
  DocumentCollaborationMergeRequest,
  DocumentCollaborationMergeResponse,
  DocumentCommentCreateRequest,
  DocumentCommentCreateResponse,
  DocumentCommentReopenResponse,
  DocumentCommentReplyCreateRequest,
  DocumentCommentReplyCreateResponse,
  DocumentCommentResolveResponse,
  DocumentDecision,
  DocumentDecisionResponse,
  DocumentEditRequest,
  DocumentEditResponse,
  DocumentMarkingsRequest,
  DocumentMarkingsResponse,
  DocumentPresenceUpdateRequest,
  DocumentVersionRestoreRequest,
} from '@obiter/contracts'
import { ApiError, apiFetch } from './api'
import { documentsKeys, type DocumentDetailResponse } from './documents'
import { workspaceKeys } from './document-workspace-queries'

function invalidateWorkspace(
  queryClient: ReturnType<typeof useQueryClient>,
  documentId: string,
  matterId: string,
) {
  return Promise.all([
    queryClient.invalidateQueries({
      queryKey: documentsKeys.detail(documentId),
    }),
    queryClient.invalidateQueries({
      queryKey: documentsKeys.byMatter(matterId),
    }),
    queryClient.invalidateQueries({
      queryKey: workspaceKeys.model(documentId),
    }),
    queryClient.invalidateQueries({
      queryKey: workspaceKeys.comments(documentId),
    }),
    queryClient.invalidateQueries({
      queryKey: workspaceKeys.trackedChanges(documentId),
    }),
    queryClient.invalidateQueries({ queryKey: workspaceKeys.sync(documentId) }),
  ])
}

function stopEditingWhenRefused(
  queryClient: ReturnType<typeof useQueryClient>,
  documentId: string,
  error: Error,
) {
  if (!(error instanceof ApiError) || ![403, 404].includes(error.status)) return
  const queryKey = documentsKeys.detail(documentId)
  queryClient.setQueryData<DocumentDetailResponse>(
    queryKey,
    (previous) => previous && { ...previous, canEdit: false },
  )
  void queryClient.invalidateQueries({ queryKey, refetchType: 'none' })
}

export function useCreateDocumentComment(documentId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: DocumentCommentCreateRequest) =>
      apiFetch<DocumentCommentCreateResponse>(
        `/api/documents/${documentId}/comments`,
        { method: 'POST', body: JSON.stringify(input) },
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: workspaceKeys.comments(documentId),
      }),
  })
}

export function useReplyDocumentComment(documentId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      commentId: string
      reply: DocumentCommentReplyCreateRequest
    }) =>
      apiFetch<DocumentCommentReplyCreateResponse>(
        `/api/documents/${documentId}/comments/${input.commentId}/replies`,
        { method: 'POST', body: JSON.stringify(input.reply) },
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: workspaceKeys.comments(documentId),
      }),
  })
}

export function useResolveDocumentComment(documentId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (commentId: string) =>
      apiFetch<DocumentCommentResolveResponse>(
        `/api/documents/${documentId}/comments/${commentId}/resolve`,
        { method: 'PATCH', body: JSON.stringify({}) },
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: workspaceKeys.comments(documentId),
      }),
  })
}

export function useReopenDocumentComment(documentId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (commentId: string) =>
      apiFetch<DocumentCommentReopenResponse>(
        `/api/documents/${documentId}/comments/${commentId}/reopen`,
        { method: 'PATCH', body: JSON.stringify({}) },
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: workspaceKeys.comments(documentId),
      }),
  })
}

export function useEditDocument(
  documentId: string,
  matterId: string,
  onCommitted?: (
    input: DocumentEditRequest,
    saved: DocumentEditResponse,
  ) => void,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: DocumentEditRequest) =>
      apiFetch<DocumentEditResponse>(`/api/documents/${documentId}/edit`, {
        method: 'POST',
        body: JSON.stringify(documentEditBatches(input)),
      }),
    onSuccess: (saved, input) => {
      onCommitted?.(input, saved)
      return invalidateWorkspace(queryClient, documentId, matterId)
    },
    onError: (error) => stopEditingWhenRefused(queryClient, documentId, error),
  })
}

export function useUpdateDocumentMarkings(
  documentId: string,
  matterId: string,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: DocumentMarkingsRequest) =>
      apiFetch<DocumentMarkingsResponse>(
        `/api/documents/${documentId}/markings`,
        { method: 'POST', body: JSON.stringify(input) },
      ),
    onSuccess: () => invalidateWorkspace(queryClient, documentId, matterId),
  })
}

export function useTrackedChangeDecision(documentId: string, matterId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ everything, ...input }: DocumentDecision) =>
      apiFetch<DocumentDecisionResponse>(
        `/api/documents/${documentId}/tracked-changes/decision${everything ? '?everything=true' : ''}`,
        { method: 'POST', body: JSON.stringify(input) },
      ),
    onSuccess: () => invalidateWorkspace(queryClient, documentId, matterId),
    onError: (error) => stopEditingWhenRefused(queryClient, documentId, error),
  })
}

export function useRestoreDocumentVersion(
  documentId: string,
  matterId: string,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      versionId,
      ...request
    }: DocumentVersionRestoreRequest & { versionId: string }) =>
      documentVersionRestoreResponseSchema.parse(
        await apiFetch(
          `/api/documents/${documentId}/versions/${versionId}/restore`,
          { method: 'POST', body: JSON.stringify(request) },
        ),
      ),
    onSuccess: () => invalidateWorkspace(queryClient, documentId, matterId),
  })
}

export function useCollaborationMerge(
  documentId: string,
  matterId: string,
  onCommitted?: (
    input: DocumentCollaborationMergeRequest,
    saved: DocumentCollaborationMergeResponse,
  ) => void,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: DocumentCollaborationMergeRequest) =>
      apiFetch<DocumentCollaborationMergeResponse>(
        `/api/documents/${documentId}/collaboration/merge`,
        { method: 'POST', body: JSON.stringify(input) },
      ),
    onSuccess: (saved, input) => {
      onCommitted?.(input, saved)
      return invalidateWorkspace(queryClient, documentId, matterId)
    },
  })
}

export function usePresenceUpdate() {
  return useMutation({
    mutationFn: async ({
      documentId,
      input,
      signal,
    }: {
      documentId: string
      input: DocumentPresenceUpdateRequest
      signal: AbortSignal
    }) => {
      try {
        signal.throwIfAborted()
        await apiFetch<void>(
          `/api/documents/${documentId}/collaboration/presence`,
          {
            method: 'PUT',
            body: JSON.stringify(input),
            signal,
          },
        )
      } catch (error) {
        if (!signal.aborted) throw error
      }
    },
  })
}
