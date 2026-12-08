import { z } from 'zod'

const idSchema = z.string().min(1)

export const agentDiagramNodeStatusSchema = z.enum([
  'active',
  'qualified',
  'superseded',
  'neutral',
])
export type AgentDiagramNodeStatus = z.infer<
  typeof agentDiagramNodeStatusSchema
>

export const agentDiagramNodeTargetSchema = z
  .object({
    evidenceId: idSchema,
    citation: z.string().min(1).optional(),
    pinpoint: z.string().min(1).optional(),
  })
  .strict()
export type AgentDiagramNodeTarget = z.infer<
  typeof agentDiagramNodeTargetSchema
>

export const agentDiagramNodeDetailSchema = z
  .object({
    label: z.string().min(1),
    description: z.string().min(1).optional(),
    badge: z.string().min(1).optional(),
  })
  .strict()
export type AgentDiagramNodeDetail = z.infer<
  typeof agentDiagramNodeDetailSchema
>

export const agentDiagramNodeSchema = z
  .object({
    id: idSchema,
    label: z.string().min(1),
    subtitle: z.string().min(1).optional(),
    group: z.string().min(1).optional(),
    status: agentDiagramNodeStatusSchema.optional(),
    target: agentDiagramNodeTargetSchema.optional(),
    details: z.array(agentDiagramNodeDetailSchema).optional(),
  })
  .strict()
export type AgentDiagramNode = z.infer<typeof agentDiagramNodeSchema>

export const agentDiagramEdgeRelationSchema = z.enum([
  'primary',
  'support',
  'refine',
  'contrast',
  'supersede',
])
export type AgentDiagramEdgeRelation = z.infer<
  typeof agentDiagramEdgeRelationSchema
>

export const agentDiagramEdgeSchema = z
  .object({
    id: idSchema,
    from: idSchema,
    to: idSchema,
    label: z.string().min(1),
    relation: agentDiagramEdgeRelationSchema.optional(),
    note: z.string().min(1).optional(),
    evidenceIds: z.array(idSchema).min(1),
  })
  .strict()
export type AgentDiagramEdge = z.infer<typeof agentDiagramEdgeSchema>

export const agentDiagramBlockSchema = z
  .object({
    kind: z.literal('diagram'),
    title: z.string().min(1),
    layout: z.enum(['hierarchy', 'timeline', 'graph']),
    nodes: z.array(agentDiagramNodeSchema).min(1),
    edges: z.array(agentDiagramEdgeSchema),
  })
  .strict()
  .superRefine((block, context) => {
    const nodeIds = new Set<string>()
    for (const [index, node] of block.nodes.entries()) {
      if (nodeIds.has(node.id))
        context.addIssue({
          code: 'custom',
          path: ['nodes', index, 'id'],
          message: 'Diagram node ids must be unique.',
        })
      nodeIds.add(node.id)
    }
    for (const [index, edge] of block.edges.entries()) {
      if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to))
        context.addIssue({
          code: 'custom',
          path: ['edges', index],
          message: 'Diagram edges must connect nodes present in the diagram.',
        })
    }
  })
export type AgentDiagramBlock = z.infer<typeof agentDiagramBlockSchema>

export const stagedDocumentPreviewSchema = z
  .object({
    title: z.string().min(1),
    filename: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._ -]{0,120}\.docx$/u),
    sectionCount: z.number().int().positive(),
    wordCount: z.number().int().nonnegative().optional(),
  })
  .strict()
export type StagedDocumentPreview = z.infer<typeof stagedDocumentPreviewSchema>
