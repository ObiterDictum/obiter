import { describe, expect, it, mock } from 'bun:test'
import { createDirectBatchClassifier } from './batch'

function fixture(data: number[], dims = [1, 1, 2], attention = [1]) {
  const dispose = mock(() => {})
  const tokenizer = Object.assign(
    () => ({
      input_ids: { dims: [1, 1], data: [0], dispose },
      attention_mask: { dims: [1, 1], data: attention, dispose },
    }),
    { model: { vocab: ['Example'] } },
  )
  const model = Object.assign(
    async () => ({ logits: { dims, data, dispose } }),
    { config: { id2label: { 0: 'O', 1: 'B-SURNAME' } } },
  )
  const classify = createDirectBatchClassifier(
    Object.assign(async () => [], { tokenizer, model }),
  )
  if (!classify) throw new Error('Expected direct classification')
  return { classify, dispose }
}

describe('direct token classification', () => {
  it('distinguishes a complete negative result from missing scores', async () => {
    const { classify } = fixture([1, 0])
    expect(await classify(['Example'])).toEqual([[]])
    const truncated = fixture([1])
    await expect(truncated.classify(['Example'])).rejects.toThrow('Incomplete')
    expect(truncated.dispose).toHaveBeenCalledTimes(3)
  })

  it('rejects a sequence shorter than the input even with a matching buffer size', async () => {
    const { classify } = fixture([], [1, 0, 2])
    await expect(classify(['Example'])).rejects.toThrow('Incomplete')
  })

  it('rejects a non-finite score even when the other label predicts no entity', async () => {
    const { classify } = fixture([1, NaN])
    await expect(classify(['Example'])).rejects.toThrow('Invalid')
  })
  it('rejects missing or invalid attention rather than accepting an all-padding negative', async () => {
    for (const attention of [[], [0], [2]]) {
      const { classify, dispose } = fixture([1, 0], undefined, attention)
      await expect(classify(['Example'])).rejects.toThrow()
      expect(dispose).toHaveBeenCalledTimes(3)
    }
  })
})
