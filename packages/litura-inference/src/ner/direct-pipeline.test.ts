import { describe, expect, it } from 'bun:test'
import {
  createDirectBatchClassifier,
  type DirectTokenClassificationPipeline,
} from './direct-pipeline'

const id2label = { 0: 'O', 1: 'B-BANK_ACCOUNT', 2: 'B-CASE_REFERENCE' }

function pipeline(
  probabilities: number[][],
  labels: Record<number, string> = id2label,
): DirectTokenClassificationPipeline {
  const length = probabilities.length
  const tokenizer = Object.assign(
    () => ({
      input_ids: { dims: [1, length], data: probabilities.map(() => 1) },
      attention_mask: { dims: [1, length], data: probabilities.map(() => 1) },
    }),
    { all_special_ids: [0], model: { vocab: ['[CLS]', 'token'] } },
  )
  const model = Object.assign(
    async () => ({
      logits: {
        dims: [1, length, 3],
        data: probabilities.flat().map((value) => Math.log(value)),
      },
    }),
    { config: { id2label: labels } },
  )
  return Object.assign(async () => [], {
    tokenizer,
    model,
  }) as unknown as DirectTokenClassificationPipeline
}

describe('createDirectBatchClassifier', () => {
  it('scores a token by how unlikely it is to be ordinary text', async () => {
    const classify = createDirectBatchClassifier(
      pipeline([
        [0.3, 0.36, 0.34],
        [0.9, 0.06, 0.04],
      ]),
    )

    const [entities] = await classify(['text'])

    expect(entities).toHaveLength(1)
    expect(entities![0]!.entity).toBe('B-BANK_ACCOUNT')
    expect(entities![0]!.score).toBeCloseTo(0.7)
    expect(entities![0]!.labelScore).toBeCloseTo(0.36)
  })

  it('keeps a token whose top label is ordinary text but is probably sensitive', async () => {
    const [entities] = await createDirectBatchClassifier(
      pipeline([[0.4, 0.31, 0.29]]),
    )(['text'])

    expect(entities![0]!.score).toBeCloseTo(0.6)
  })

  it('refuses a model with no outside label', () => {
    expect(() =>
      createDirectBatchClassifier(pipeline([], { 0: 'B-PERSON' })),
    ).toThrow('no outside label')
  })
})
