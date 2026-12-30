import { describe, expect, it } from 'bun:test'
import {
  redactionCheckedPictureSchema,
  redactionPageBoxSchema,
  redactionPageCheckAnswerRequestSchema,
  redactionPageCheckCoverRequestSchema,
  redactionPageCheckProgressSchema,
  redactionPageCheckStateSchema,
} from './index'

const SHA = 'a'.repeat(64)
const AT = '2026-12-30T10:00:00.000Z'
const PERSON = { id: 'usr_1', name: 'Ada Example' }
const answered = {
  state: 'nothing_showing',
  answeredBy: PERSON,
  answeredAt: AT,
}
const page = {
  pageNumber: 9,
  reasons: ['large_picture'],
  imageSha256: SHA,
  width: 595,
  height: 842,
  removedSpanIds: ['span_1'],
  boxes: [],
}
const picture = {
  id: 'pic_1',
  number: 3,
  pageNumbers: [9, 12],
  imageSha256: SHA,
  covered: false,
}
const copy = {
  id: 'chk_1',
  copySha256: SHA,
  totalPages: 84,
  startedBy: PERSON,
  startedAt: AT,
}

const accepts = (state: unknown) =>
  redactionPageCheckStateSchema.safeParse(state).success

describe('a page check', () => {
  it('lets pages and pictures wait for an answer while it is in progress', () => {
    expect(
      accepts({
        ...copy,
        state: 'in_progress',
        pages: [
          {
            ...page,
            suggestedBoxes: [],
            viewers: [PERSON],
            result: { state: 'to_check' },
          },
        ],
        pictures: [{ ...picture, suggestedCover: false, result: answered }],
      }),
    ).toBe(true)
  })

  it('is released only when every page and picture has an answer', () => {
    const released = {
      ...copy,
      state: 'released',
      releasedBy: PERSON,
      releasedAt: AT,
      pages: [{ ...page, result: answered }],
      pictures: [{ ...picture, result: answered }],
    }
    const waiting = { state: 'to_check' }
    expect(accepts(released)).toBe(true)
    expect(
      accepts({ ...released, pages: [{ ...page, result: waiting }] }),
    ).toBe(false)
    expect(
      accepts({ ...released, pictures: [{ ...picture, result: waiting }] }),
    ).toBe(false)
  })

  it('keeps the record when the person who answered can no longer be named', () => {
    const { result } = redactionCheckedPictureSchema.parse({
      ...picture,
      suggestedCover: false,
      result: { ...answered, answeredBy: { id: 'usr_1', name: null } },
    })
    expect(result).toMatchObject({ answeredBy: { id: 'usr_1', name: null } })
  })

  it('counts completed checks out of a total that is never exceeded', () => {
    const progress = redactionPageCheckProgressSchema
    expect(progress.safeParse({ completed: 7, total: 7 }).success).toBe(true)
    expect(progress.safeParse({ completed: 8, total: 7 }).success).toBe(false)
    expect(progress.safeParse({ completed: 0, total: 0 }).success).toBe(false)
  })
})

describe('an answer', () => {
  const answer = {
    checkId: 'chk_1',
    item: { kind: 'page', pageNumber: 9 },
    imageSha256: SHA,
    answer: 'nothing_showing',
  }

  it('names the exact image the person looked at', () => {
    const { imageSha256: _, ...withoutImage } = answer
    const schema = redactionPageCheckAnswerRequestSchema
    expect(schema.safeParse(answer).success).toBe(true)
    expect(schema.safeParse(withoutImage).success).toBe(false)
  })

  it('covers one page or one picture and cannot name a list', () => {
    const schema = redactionPageCheckAnswerRequestSchema
    expect(
      schema.safeParse({
        ...answer,
        item: { kind: 'picture', pictureId: 'pic_1' },
      }).success,
    ).toBe(true)
    expect(schema.safeParse({ ...answer, pagesToCheck: [9] }).success).toBe(
      false,
    )
  })
})

describe('a box', () => {
  it('has a size and stays on the page', () => {
    const accepted = (box: unknown) =>
      redactionPageBoxSchema.safeParse(box).success
    expect(accepted({ x: 0, y: 0, width: 1, height: 1 })).toBe(true)
    expect(accepted({ x: 0.5, y: 0, width: 0.6, height: 0.1 })).toBe(false)
    expect(accepted({ x: 0, y: 0.95, width: 0.1, height: 0.1 })).toBe(false)
    expect(accepted({ x: 0.1, y: 0.1, width: 0, height: 0.1 })).toBe(false)
    expect(accepted({ x: NaN, y: 0.1, width: 0.1, height: 0.1 })).toBe(false)
  })

  it('is needed to cover a page, while a small picture is covered whole', () => {
    const accepted = (request: Record<string, unknown>) =>
      redactionPageCheckCoverRequestSchema.safeParse({
        checkId: 'chk_1',
        imageSha256: SHA,
        ...request,
      }).success
    const box = { x: 0.1, y: 0.1, width: 0.2, height: 0.1 }
    expect(accepted({ kind: 'page', pageNumber: 9, boxes: [box] })).toBe(true)
    expect(accepted({ kind: 'page', pageNumber: 9, boxes: [] })).toBe(false)
    expect(accepted({ kind: 'picture', pictureId: 'pic_1' })).toBe(true)
    expect(
      accepted({ kind: 'picture', pictureId: 'pic_1', boxes: [box] }),
    ).toBe(false)
  })
})
