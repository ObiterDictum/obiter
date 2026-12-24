import type { z } from 'zod'
import { documentEditRequestSchema as scriboDocumentEditRequestSchema } from '@scribo/contracts'

export const DOCUMENT_EDIT_OPERATION_MAX_COUNT = 100

export const documentEditRequestSchema = scriboDocumentEditRequestSchema.refine(
  ({ operations }) => operations.length <= DOCUMENT_EDIT_OPERATION_MAX_COUNT,
  {
    path: ['operations'],
    message: `An edit request can carry at most ${DOCUMENT_EDIT_OPERATION_MAX_COUNT} operations.`,
  },
)
export type DocumentEditRequest = z.infer<typeof documentEditRequestSchema>
