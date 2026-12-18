import { z } from 'zod'

const workspaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(['personal', 'organisation']).optional(),
})

const meResponseSchema = z.object({
  user: z.object({
    id: z.string(),
    email: z.string(),
    name: z.string().nullable().optional(),
  }),
  activeOrganisationId: z.string().nullable().optional(),
  organisations: z.array(workspaceSchema).default([]),
})

const matterSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  reference: z.string().nullable().optional(),
})

const mattersResponseSchema = z.object({
  matters: z.array(matterSummarySchema),
})

const matterDocumentSchema = z.object({
  id: z.string(),
  name: z.string().nullable().optional(),
  logicalKey: z.string(),
  currentVersion: z
    .object({
      id: z.string(),
      filename: z.string(),
      versionNumber: z.number(),
      documentStatus: z.string(),
    })
    .nullable()
    .optional(),
})

const matterDocumentsResponseSchema = z.object({
  documents: z.array(matterDocumentSchema),
})

const verifyFindingSchema = z.object({
  citation: z.string(),
  status: z.enum(['verified', 'uncertain', 'not_found']),
  summary: z.string(),
})

const verifyResponseSchema = z.object({
  findings: z.array(verifyFindingSchema),
})

const redactionSpanSchema = z.object({
  text: z.string(),
  label: z.string(),
  replacement: z.string(),
})

const redactionDetectResponseSchema = z.object({
  spans: z.array(redactionSpanSchema),
})

const proposedEditSchema = z.object({
  searchText: z.string(),
  replacementText: z.string(),
  replacementOoxml: z.string().optional(),
  rationale: z.string(),
})

const agentSuggestionResponseSchema = z.object({
  reply: z.string(),
  proposedEdit: proposedEditSchema.nullable().optional(),
  proposedEdits: z.array(proposedEditSchema).default([]),
})

export type WordAddinSession = z.infer<typeof meResponseSchema>
export type WordAddinMatter = z.infer<typeof matterSummarySchema>
export type WordAddinDocument = z.infer<typeof matterDocumentSchema>
export type WordAddinVerifyFinding = z.infer<typeof verifyFindingSchema>
export type WordAddinRedactionSpan = z.infer<typeof redactionSpanSchema>
export type WordAddinProposedEdit = z.infer<typeof proposedEditSchema>
export type WordAddinAgentSuggestion = z.infer<
  typeof agentSuggestionResponseSchema
>

export interface WordAddinChatTurn {
  role: 'user' | 'assistant'
  text: string
}

export class WordAddinApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function requestJson<T>(
  path: string,
  schema: z.ZodType<T>,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(path, {
    credentials: 'include',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  })
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new WordAddinApiError(
      response.status,
      detail.trim() || `Request failed with status ${response.status}.`,
    )
  }
  const raw: unknown = await response.json()
  return schema.parse(raw)
}

export function fetchWordAddinSession(): Promise<WordAddinSession> {
  return requestJson('/api/me', meResponseSchema)
}

export async function switchWordAddinWorkspace(
  organisationId: string,
): Promise<void> {
  const response = await fetch('/api/me/active-organisation', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ organisationId }),
  })
  if (!response.ok) {
    throw new WordAddinApiError(
      response.status,
      'Could not switch active workspace.',
    )
  }
}

export async function fetchWordAddinMatters(): Promise<WordAddinMatter[]> {
  const data = await requestJson('/api/matters', mattersResponseSchema)
  return data.matters
}

export async function fetchWordAddinMatterDocuments(
  matterId: string,
): Promise<WordAddinDocument[]> {
  const data = await requestJson(
    `/api/matters/${encodeURIComponent(matterId)}/documents`,
    matterDocumentsResponseSchema,
  )
  return data.documents
}

export async function verifyWordSelection(
  matterId: string,
  text: string,
): Promise<WordAddinVerifyFinding[]> {
  const data = await requestJson(
    '/api/verify/check-text',
    verifyResponseSchema,
    {
      method: 'POST',
      body: JSON.stringify({ matterId, text }),
    },
  )
  return data.findings
}

export async function detectWordRedactions(
  matterId: string,
  text: string,
): Promise<WordAddinRedactionSpan[]> {
  const data = await requestJson(
    `/api/matters/${encodeURIComponent(matterId)}/redaction-detect`,
    redactionDetectResponseSchema,
    {
      method: 'POST',
      body: JSON.stringify({ text }),
    },
  )
  return data.spans
}

export function askWordAddinAgent(input: {
  matterId: string
  prompt: string
  selectionText: string
  history?: WordAddinChatTurn[]
}): Promise<WordAddinAgentSuggestion> {
  return requestJson('/api/agent/word-suggest', agentSuggestionResponseSchema, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}
