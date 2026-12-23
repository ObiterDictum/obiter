import { agentModelUsageSchema } from './agent-connections'
import { z } from 'zod'
import {
  agentDiagramBlockSchema,
  stagedDocumentPreviewSchema,
} from './agent-diagram'
import { agentThinkingLevelSchema } from './agent-models'
import {
  claimEvidenceReferences,
  claimsReachingSupport,
  inferenceGraphHasCycle,
} from './agent-session-claim-graph'
import {
  agentEvidenceSchema,
  agentFailureReasonSchema,
  agentRefusalCodeSchema,
  agentRefusalReasonSchema,
  agentRefusalSchema,
  agentRunBaseSchema,
  agentRunBudgetSchema,
  agentToolCallSchema,
  agentToolIdSchema,
} from './agent-legacy-run'

const timestampSchema = z.string().datetime({ offset: true })
const idSchema = z.string().min(1)

export const agentSessionToolIdSchema = z.enum([
  'search_law',
  'read_authority',
  'sweep_matter',
  'read_matter_document',
  'map_matter_documents',
  'stage_document_changes',
  'stage_matter_document',
  'read_tool_result',
  'toolbox',
  ...agentToolIdSchema.options,
])
export type AgentSessionToolId = z.infer<typeof agentSessionToolIdSchema>

export const agentSessionRunBudgetSchema = agentRunBudgetSchema.extend({
  cachedInputTokens: z.number().int().nonnegative().default(0),
  freshInputTokens: z.number().int().nonnegative().default(0),
  outputTokens: z.number().int().nonnegative().default(0),
})
export type AgentSessionRunBudget = z.infer<typeof agentSessionRunBudgetSchema>

export const agentSessionModeSchema = z.enum(['supervised', 'auto_tracked'])
export type AgentSessionMode = z.infer<typeof agentSessionModeSchema>
export const agentSessionTaintSchema = z.enum(['clean', 'matter_tainted'])
export type AgentSessionTaint = z.infer<typeof agentSessionTaintSchema>

export const agentSessionSchema = z
  .object({
    model: z.string().min(1).optional(),
    thinking: agentThinkingLevelSchema.optional(),
    id: idSchema,
    matterId: idSchema.nullable(),
    title: z.string().min(1),
    mode: agentSessionModeSchema,
    taint: agentSessionTaintSchema,
    turnCount: z.number().int().nonnegative(),
    activeRunId: idSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()
  .refine(
    (session) =>
      session.matterId === null || session.taint === 'matter_tainted',
    'Matter sessions are tainted.',
  )
export type AgentSession = z.infer<typeof agentSessionSchema>

export const pendingApprovalSummarySchema = z
  .object({
    id: idSchema,
    kind: z.enum(['document_changes', 'document_creation', 'mcp_egress']),
    payloadSha256: z.string().regex(/^[a-f0-9]{64}$/),
    baseVersionId: idSchema.nullable(),
    documentPreview: stagedDocumentPreviewSchema.optional(),
    expiresAt: timestampSchema,
  })
  .strict()
  .refine(
    (approval) =>
      approval.kind !== 'document_changes' || approval.baseVersionId !== null,
    'Document changes require a base version.',
  )
export type PendingApprovalSummary = z.infer<
  typeof pendingApprovalSummarySchema
>

export const agentSessionClaimModelCheckStatusSchema = z.enum([
  'unconfirmed',
  'skipped',
  'not_needed',
])
export type AgentSessionClaimModelCheckStatus = z.infer<
  typeof agentSessionClaimModelCheckStatusSchema
>

const agentSessionClaimCheckSchema = z
  .object({
    deterministic: z.literal('passed'),
    model: z
      .object({
        verdict: z.enum(['supported', 'overstated', 'not_addressed']),
        checkerModel: z.string(),
      })
      .strict()
      .nullable(),
    modelCheckStatus: agentSessionClaimModelCheckStatusSchema.optional(),
  })
  .strict()

const claimBaseFields = {
  claimId: idSchema,
  text: z.string().min(1),
  check: agentSessionClaimCheckSchema.nullable(),
}
const claimUseSchema = z.enum(['support', 'reported']).default('support')

const quotedClaimSchema = z
  .object({
    kind: z.literal('quoted'),
    ...claimBaseFields,
    evidenceId: idSchema,
    quote: z.string().min(1),
    use: claimUseSchema,
  })
  .strict()
  .superRefine((claim, context) => {
    if (!claim.text.includes(claim.quote))
      context.addIssue({
        code: 'custom',
        path: ['quote'],
        message: 'A quote must occur within its claim text.',
      })
  })

export const agentSessionClaimSchema = z.discriminatedUnion('kind', [
  quotedClaimSchema,
  z
    .object({
      kind: z.literal('paraphrase'),
      ...claimBaseFields,
      evidenceIds: z.array(idSchema).min(1),
      use: claimUseSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal('inference'),
      ...claimBaseFields,
      restsOn: z.array(idSchema).min(1),
    })
    .strict(),
  z
    .object({
      kind: z.literal('negative'),
      ...claimBaseFields,
      searchIds: z.array(idSchema).min(1),
    })
    .strict(),
  z
    .object({
      kind: z.literal('framing'),
      ...claimBaseFields,
    })
    .strict(),
])
export type AgentSessionClaim = z.infer<typeof agentSessionClaimSchema>

export const agentDeliverableBlockSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('prose'),
      claims: z.array(agentSessionClaimSchema).min(1),
    })
    .strict(),
  z
    .object({
      kind: z.literal('table'),
      headers: z.array(z.string().min(1)).min(1),
      rows: z.array(z.array(agentSessionClaimSchema).min(1)).min(1),
    })
    .strict(),
  z
    .object({
      kind: z.literal('document_change_set'),
      documentId: idSchema,
      baseVersionId: idSchema,
      trackedCount: z.number().int().nonnegative(),
      untrackedStructuralCount: z.number().int().nonnegative(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('scope_caveats'),
      caveats: z.array(z.string().min(1)).min(1),
    })
    .strict(),
  z
    .object({
      kind: z.literal('search_record'),
      corpusScope: z.string(),
      searches: z
        .array(
          z
            .object({
              searchId: idSchema,
              query: z.string(),
              scope: z.string(),
              hitCount: z.number().int().nonnegative(),
              failed: z.boolean(),
            })
            .strict(),
        )
        .min(1),
    })
    .strict(),
  z
    .object({
      kind: z.literal('removed_claims'),
      items: z
        .array(
          z
            .object({
              text: z.string().min(1),
              reason: z.enum([
                'unsupported',
                'contradicted',
                'depends_on_removed',
              ]),
            })
            .strict(),
        )
        .min(1),
    })
    .strict(),
  agentDiagramBlockSchema,
])
export type AgentDeliverableBlock = z.infer<typeof agentDeliverableBlockSchema>

export const agentSessionEvidenceSchema = z.union([
  agentEvidenceSchema,
  z
    .object({
      kind: z.literal('legislation_provision'),
      evidenceId: idSchema,
      authorityId: idSchema,
      title: z.string().min(1),
      provisionPath: z.string().min(1),
      status: z.string().min(1),
      currencyVerified: z.boolean(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('mcp_result'),
      evidenceId: idSchema,
      serverSlug: idSchema,
      toolName: idSchema,
      summary: z.string().min(1),
    })
    .strict(),
  z
    .object({
      kind: z.literal('case_law_paragraph'),
      evidenceId: idSchema,
      authorityId: idSchema,
      title: z.string(),
      neutralCitation: z.string().nullable(),
      paragraphNumber: z.number().int().positive(),
      court: z.string().nullable(),
      decisionDate: z.iso.date().nullable(),
      speaker: z.string().nullable(),
      passageType: z.enum([
        'reasoning',
        'submission',
        'dissent',
        'unclassified',
      ]),
      treatmentStatus: z.enum(['not_checked', 'no_adverse', 'adverse']),
      treatmentNote: z.string().nullable(),
      excerpt: z.string().nullable().optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('search'),
      evidenceId: idSchema,
      query: z.string(),
      scope: z.string(),
      hitCount: z.number().int().nonnegative(),
      failed: z.boolean(),
    })
    .strict(),
])
export type AgentSessionEvidence = z.infer<typeof agentSessionEvidenceSchema>

const sessionRunBaseSchema = agentRunBaseSchema.extend({
  matterId: idSchema.nullable(),
  sessionId: idSchema,
  connectionId: z.string().uuid().nullable().optional(),
  modelGroup: z.string().optional(),
  usage: z.array(agentModelUsageSchema).optional(),
  modelLabel: z.string().min(1).optional(),
  thinking: agentThinkingLevelSchema.optional(),
  budget: agentSessionRunBudgetSchema,
  mode: agentSessionModeSchema,
  toolAllowList: z.array(agentSessionToolIdSchema),
  matterTextRedaction: z.enum(['off', 'pseudonymised']).optional(),
})
export const agentSessionRefusalCodeSchema = z.enum([
  ...agentRefusalCodeSchema.options,
  'org_monthly_cap',
  'approval_stale',
  'strict_lockdown_conflict',
])
export type AgentSessionRefusalCode = z.infer<
  typeof agentSessionRefusalCodeSchema
>
const agentSessionRefusalSchema = agentRefusalSchema.extend({
  code: agentSessionRefusalCodeSchema,
})

export const agentSessionFailureReasonSchema = z.enum([
  ...agentFailureReasonSchema.options,
  'limit_exceeded',
  'provider_quota_exhausted',
])
export type AgentSessionFailureReason = z.infer<
  typeof agentSessionFailureReasonSchema
>

export const agentSessionRunSchema = z
  .discriminatedUnion('status', [
    sessionRunBaseSchema.extend({
      status: z.enum(['queued', 'running']),
      stopReason: z.null(),
    }),
    sessionRunBaseSchema.extend({
      status: z.literal('waiting_for_approval'),
      stopReason: z.null(),
      pendingApproval: pendingApprovalSummarySchema,
    }),
    sessionRunBaseSchema.extend({
      status: z.literal('completed'),
      stopReason: z.enum(['completed', 'insufficient_evidence']),
      deliverables: z.array(agentDeliverableBlockSchema),
      evidence: z.array(agentSessionEvidenceSchema),
    }),
    sessionRunBaseSchema.extend({
      status: z.literal('failed'),
      stopReason: agentSessionFailureReasonSchema,
      message: z.string().min(1),
    }),
    sessionRunBaseSchema.extend({
      status: z.literal('cancelled'),
      stopReason: z.literal('user_cancelled'),
    }),
    sessionRunBaseSchema.extend({
      status: z.literal('refused'),
      stopReason: agentRefusalReasonSchema,
      refusal: agentSessionRefusalSchema,
    }),
  ])
  .superRefine((run, context) => {
    if (run.status !== 'completed') return
    const evidenceIds = new Set(run.evidence.map((item) => item.evidenceId))
    const claims: Array<{ claim: AgentSessionClaim; blockIndex: number }> = []
    for (const [blockIndex, block] of run.deliverables.entries()) {
      if (block.kind === 'prose')
        for (const claim of block.claims) claims.push({ claim, blockIndex })
      if (block.kind === 'table')
        for (const row of block.rows)
          for (const claim of row) claims.push({ claim, blockIndex })
      if (
        block.kind === 'table' &&
        block.rows.some((row) => row.length !== block.headers.length)
      )
        context.addIssue({
          code: 'custom',
          path: ['deliverables', blockIndex, 'rows'],
          message: 'Table rows must match the header count.',
        })
      if (block.kind === 'diagram') {
        for (const node of block.nodes) {
          if (node.target && !evidenceIds.has(node.target.evidenceId))
            context.addIssue({
              code: 'custom',
              path: ['deliverables', blockIndex, 'nodes'],
              message:
                'Every diagram reference must refer to supplied evidence.',
            })
        }
        for (const edge of block.edges) {
          if (edge.evidenceIds.some((id) => !evidenceIds.has(id)))
            context.addIssue({
              code: 'custom',
              path: ['deliverables', blockIndex, 'edges'],
              message: 'Every diagram edge must refer to supplied evidence.',
            })
        }
      }
    }

    const claimsById = new Map<string, AgentSessionClaim>()
    for (const { claim, blockIndex } of claims) {
      if (claimsById.has(claim.claimId))
        context.addIssue({
          code: 'custom',
          path: ['deliverables', blockIndex],
          message: 'Claim ids must be unique within a run.',
        })
      claimsById.set(claim.claimId, claim)
      if (claimEvidenceReferences(claim).some((id) => !evidenceIds.has(id)))
        context.addIssue({
          code: 'custom',
          path: ['deliverables', blockIndex],
          message: 'Every citation must refer to supplied evidence.',
        })
      if (claim.check === null)
        context.addIssue({
          code: 'custom',
          path: ['deliverables', blockIndex],
          message: 'Every completed-run claim requires a check.',
        })
    }

    const supportedClaimIds = claimsReachingSupport(claimsById)
    const hasInferenceCycle = inferenceGraphHasCycle(claimsById)
    for (const { claim, blockIndex } of claims) {
      if (claim.kind !== 'inference') continue
      if (claim.restsOn.some((id) => !claimsById.has(id)))
        context.addIssue({
          code: 'custom',
          path: ['deliverables', blockIndex],
          message:
            'Every inference dependency must refer to a claim in the run.',
        })
      if (hasInferenceCycle)
        context.addIssue({
          code: 'custom',
          path: ['deliverables', blockIndex],
          message: 'Inference claims cannot rest on themselves.',
        })
      if (!supportedClaimIds.has(claim.claimId))
        context.addIssue({
          code: 'custom',
          path: ['deliverables', blockIndex],
          message:
            'Every inference must reach a supporting quotation or paraphrase.',
        })
    }

    if (
      run.stopReason === 'insufficient_evidence' &&
      !run.deliverables.some((block) => block.kind === 'search_record')
    )
      context.addIssue({
        code: 'custom',
        path: ['deliverables'],
        message: 'Insufficient evidence requires a search record.',
      })
  })
export type AgentSessionRun = z.infer<typeof agentSessionRunSchema>

export const agentSessionToolCallSchema = agentToolCallSchema.extend({
  matterId: idSchema.nullable(),
  tool: agentSessionToolIdSchema,
})
export type AgentSessionToolCall = z.infer<typeof agentSessionToolCallSchema>

export const authorityMapResponseSchema = z
  .object({
    available: z.boolean(),
    diagram: agentDiagramBlockSchema.nullable(),
    evidence: z.array(agentSessionEvidenceSchema),
  })
  .strict()
export type AuthorityMapResponse = z.infer<typeof authorityMapResponseSchema>
