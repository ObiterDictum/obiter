import { z } from 'zod'

export const REDACTION_PAGE_CHECK_LIMITS = {
  pages: 50,
  pictures: 100,
  boxesPerRequest: 50,
} as const

const id = z.string().min(1).max(255)
const sha256 = z.string().regex(/^[0-9a-f]{64}$/u)
const timestamp = z.string().datetime({ offset: true })
const count = z.number().int().nonnegative()
const pageNumber = z.number().int().positive()

const checkerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).nullable(),
  formerMember: z.literal(true).optional(),
})
export type RedactionPageChecker = z.infer<typeof checkerSchema>

function ascending(numbers: readonly number[]) {
  return numbers.every(
    (value, index) => index === 0 || value > (numbers[index - 1] ?? 0),
  )
}

export const redactionPageCheckProgressSchema = z
  .object({ completed: count, total: z.number().int().positive() })
  .refine(
    ({ completed, total }) => completed <= total,
    'Completed checks cannot exceed the total.',
  )

export const redactionPageBoxSchema = z
  .object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    width: z.number().positive().max(1),
    height: z.number().positive().max(1),
  })
  .strict()
  .refine(
    ({ x, y, width, height }) => x + width <= 1 && y + height <= 1,
    'A box must stay on the page.',
  )
export type RedactionPageBox = z.infer<typeof redactionPageBoxSchema>

export const redactionPageCheckReasonSchema = z.enum([
  'large_picture',
  'removed_words_over_picture',
])

const answeredSchema = z.object({
  state: z.literal('nothing_showing'),
  answeredBy: checkerSchema,
  answeredAt: timestamp,
})

export const redactionPageCheckResultSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('to_check') }),
  answeredSchema,
])

const checkedPageShape = {
  pageNumber,
  reasons: z.array(redactionPageCheckReasonSchema).min(1),
  imageSha256: sha256,
  width: z.number().positive(),
  height: z.number().positive(),
  removedSpanIds: z.array(z.string().min(1)),
  boxes: z.array(redactionPageBoxSchema),
}

const checkedPictureShape = {
  id,
  number: z.number().int().positive(),
  pageNumbers: z
    .array(pageNumber)
    .min(1)
    .refine(ascending, 'Page numbers must be in order.'),
  imageSha256: sha256,
  covered: z.boolean(),
}

export const redactionCheckedPageSchema = z.object({
  ...checkedPageShape,
  suggestedBoxes: z.array(redactionPageBoxSchema),
  result: redactionPageCheckResultSchema,
  viewers: z.array(checkerSchema),
})

export const redactionCheckedPictureSchema = z.object({
  ...checkedPictureShape,
  suggestedCover: z.boolean(),
  result: redactionPageCheckResultSchema,
})

export const redactionPageCheckTooLargeSchema = z.object({
  totalPages: pageNumber,
  pagesToCheck: count,
  picturesToCheck: count,
  parts: z.array(
    z
      .object({
        fromPage: pageNumber,
        toPage: pageNumber,
        pagesToCheck: count,
        picturesToCheck: count,
      })
      .refine(({ fromPage, toPage }) => fromPage <= toPage),
  ),
})
export type RedactionPageCheckTooLarge = z.infer<
  typeof redactionPageCheckTooLargeSchema
>

const heldCopyShape = {
  id,
  copySha256: sha256,
  totalPages: pageNumber,
  startedBy: checkerSchema,
  startedAt: timestamp,
}

export const redactionPageCheckSchema = z.object({
  ...heldCopyShape,
  state: z.literal('in_progress'),
  pages: z.array(redactionCheckedPageSchema),
  pictures: z.array(redactionCheckedPictureSchema),
})
export type RedactionPageCheck = z.infer<typeof redactionPageCheckSchema>

export const redactionPageCheckStateSchema = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('not_started'),
    tooLarge: redactionPageCheckTooLargeSchema.nullable(),
  }),
  redactionPageCheckSchema,
  z.object({
    state: z.literal('cancelled'),
    id,
    cancelledBy: checkerSchema,
    cancelledAt: timestamp,
    completed: count,
    pagesWithBoxes: z.array(pageNumber),
    spanId: z.string().min(1).nullable(),
  }),
  z.object({
    ...heldCopyShape,
    state: z.literal('released'),
    releasedBy: checkerSchema,
    releasedAt: timestamp,
    pages: z.array(z.object({ ...checkedPageShape, result: answeredSchema })),
    pictures: z.array(
      z.object({ ...checkedPictureShape, result: answeredSchema }),
    ),
  }),
])
export type RedactionPageCheckState = z.infer<
  typeof redactionPageCheckStateSchema
>

export const redactionPageCheckItemSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('page'), pageNumber }).strict(),
  z.object({ kind: z.literal('picture'), pictureId: id }).strict(),
])
export type RedactionPageCheckItem = z.infer<
  typeof redactionPageCheckItemSchema
>

export const redactionPageCheckAnswerRequestSchema = z
  .object({
    checkId: id,
    item: redactionPageCheckItemSchema,
    imageSha256: sha256,
    answer: z.enum(['nothing_showing', 'something_showing']),
  })
  .strict()

export const redactionPageCheckCoverRequestSchema = z.discriminatedUnion(
  'kind',
  [
    z
      .object({
        kind: z.literal('page'),
        checkId: id,
        pageNumber,
        imageSha256: sha256,
        boxes: z
          .array(redactionPageBoxSchema)
          .min(1)
          .max(REDACTION_PAGE_CHECK_LIMITS.boxesPerRequest),
      })
      .strict(),
    z
      .object({
        kind: z.literal('picture'),
        checkId: id,
        pictureId: id,
        imageSha256: sha256,
      })
      .strict(),
  ],
)

export const redactionPageCheckReleaseRequestSchema = z
  .object({ checkId: id, copySha256: sha256 })
  .strict()

export const redactionPageCheckResponseSchema = z.object({
  pageCheck: redactionPageCheckStateSchema,
})

export const redactionFinalizePageCheckResponseSchema = z.discriminatedUnion(
  'outcome',
  [
    z.object({
      outcome: z.literal('check_required'),
      pageCheck: redactionPageCheckSchema,
    }),
    z.object({
      outcome: z.literal('too_large'),
      tooLarge: redactionPageCheckTooLargeSchema,
    }),
  ],
)
