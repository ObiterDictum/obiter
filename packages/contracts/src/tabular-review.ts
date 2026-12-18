import { z } from 'zod'

export const tabularColumnSchema = z
  .object({
    id: z.string().min(1),
    key: z.string().trim().min(1).max(80),
    label: z.string().trim().min(1).max(80),
    prompt: z.string().trim().min(1).max(300),
  })
  .strict()
export type TabularColumn = z.infer<typeof tabularColumnSchema>

export const tabularCellStatusSchema = z.enum([
  'extracted',
  'not_found',
  'uncertain',
])
export type TabularCellStatus = z.infer<typeof tabularCellStatusSchema>

export const tabularCellSchema = z
  .object({
    id: z.string().min(1),
    columnKey: z.string().trim().min(1).max(80),
    documentId: z.string().min(1),
    versionId: z.string().min(1).nullable(),
    documentName: z.string().trim().min(1).max(260),
    value: z.string().max(1000).nullable(),
    status: tabularCellStatusSchema,
    sourceExcerpt: z.string().max(1000).nullable(),
    sourceReference: z.string().max(300).nullable(),
  })
  .strict()
export type TabularCell = z.infer<typeof tabularCellSchema>

export const tabularMatrixSchema = z
  .object({
    id: z.string().min(1),
    matterId: z.string().min(1),
    name: z.string().trim().min(1).max(160),
    description: z.string().trim().max(500).nullable(),
    columns: z.array(tabularColumnSchema).min(1),
    documentCount: z.number().int().nonnegative(),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict()
export type TabularMatrix = z.infer<typeof tabularMatrixSchema>

export const tabularMatrixListResponseSchema = z
  .object({
    matrices: z.array(tabularMatrixSchema),
  })
  .strict()
export type TabularMatrixListResponse = z.infer<
  typeof tabularMatrixListResponseSchema
>

export const tabularMatrixDetailResponseSchema = z
  .object({
    matrix: tabularMatrixSchema,
    cells: z.array(tabularCellSchema),
  })
  .strict()
export type TabularMatrixDetailResponse = z.infer<
  typeof tabularMatrixDetailResponseSchema
>

export const createTabularMatrixColumnSchema = z
  .object({
    label: z.string().trim().min(1).max(80),
    prompt: z.string().trim().min(1).max(300),
  })
  .strict()
export type CreateTabularMatrixColumn = z.infer<
  typeof createTabularMatrixColumnSchema
>

export const createTabularMatrixRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(160),
    description: z.string().trim().max(500).nullable().optional(),
    columns: z.array(createTabularMatrixColumnSchema).min(1).max(12),
  })
  .strict()
export type CreateTabularMatrixRequest = z.infer<
  typeof createTabularMatrixRequestSchema
>

export const runTabularMatrixResponseSchema = z
  .object({
    matrix: tabularMatrixSchema,
    cells: z.array(tabularCellSchema),
    documentsScanned: z.number().int().nonnegative(),
  })
  .strict()
export type RunTabularMatrixResponse = z.infer<
  typeof runTabularMatrixResponseSchema
>
