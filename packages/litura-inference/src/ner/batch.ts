export interface RawEntity {
  readonly entity_group?: string
  readonly entity?: string
  readonly score: number
  readonly start: number
  readonly end: number
  readonly word: string
  readonly index?: number
}

interface DirectTensor {
  readonly dims: readonly number[]
  readonly data: ArrayLike<number | bigint>
  readonly dispose?: () => void
}

export interface DirectTokenClassificationPipeline {
  (input: string, options?: unknown): Promise<RawEntity[]>
  (input: string[], options?: unknown): Promise<RawEntity[][]>
  readonly tokenizer?: {
    (
      texts: string[],
      options: { padding: true; truncation: false; return_tensors: 'pt' },
    ): {
      readonly input_ids: DirectTensor
      readonly attention_mask: DirectTensor
    }
    readonly all_special_ids?: readonly number[]
    readonly model?: { readonly vocab?: readonly string[] }
    encode?: (t: string, o?: { add_special_tokens?: boolean }) => number[]
    tokenize?: (t: string) => string[]
  }
  readonly model?: {
    (inputs: unknown): Promise<{ readonly logits: DirectTensor }>
    readonly config?: { readonly id2label?: Readonly<Record<number, string>> }
  }
}

export function createDirectBatchClassifier(
  classifier: DirectTokenClassificationPipeline,
): ((texts: string[]) => Promise<RawEntity[][]>) | undefined {
  const tokenizer = classifier.tokenizer
  const model = classifier.model
  const id2label = model?.config?.id2label
  const vocab = tokenizer?.model?.vocab
  if (
    typeof tokenizer !== 'function' ||
    typeof model !== 'function' ||
    !id2label ||
    !vocab
  ) {
    return undefined
  }
  const specialIds = new Set(tokenizer.all_special_ids ?? [])
  return async (texts: string[]): Promise<RawEntity[][]> => {
    const inputs = tokenizer(texts, {
      padding: true,
      truncation: false,
      return_tensors: 'pt',
    })
    let logits: DirectTensor | undefined
    try {
      const result = await model(inputs)
      logits = result.logits
      const batchSize = logits.dims[0] ?? 0
      const seqLen = logits.dims[1] ?? 0
      const numLabels = logits.dims[2] ?? 0
      if (
        logits.dims.length !== 3 ||
        !Number.isSafeInteger(seqLen) ||
        seqLen < 1 ||
        !Number.isSafeInteger(numLabels) ||
        Object.keys(id2label).length !== numLabels ||
        [inputs.input_ids, inputs.attention_mask].some(
          (t) =>
            t.dims.length !== 2 ||
            t.dims[0] !== batchSize ||
            t.dims[1] !== seqLen ||
            t.data.length !== batchSize * seqLen,
        ) ||
        batchSize !== texts.length ||
        seqLen !== inputs.input_ids.dims[1] ||
        numLabels < 1 ||
        logits.data.length !== batchSize * seqLen * numLabels
      )
        throw new Error('Incomplete token classification output')
      const data = logits.data
      const inputIds = inputs.input_ids.data
      const attn = inputs.attention_mask.data
      const out: RawEntity[][] = []
      for (let b = 0; b < batchSize; b += 1) {
        const entities: RawEntity[] = []
        let seen = false
        for (let s = 0; s < seqLen; s += 1) {
          const flatIdx = b * seqLen + s
          if (Number(attn[flatIdx]) === 0) continue
          if (Number(attn[flatIdx]) !== 1)
            throw new Error('Invalid attention mask')
          const tokenId = Number(inputIds[flatIdx])
          if (specialIds.has(tokenId)) continue
          if (!vocab[tokenId]) throw new Error('Invalid token id')
          seen = true
          const base = flatIdx * numLabels
          let maxVal = -Infinity
          let maxIdx = 0
          for (let l = 0; l < numLabels; l += 1) {
            const v = Number(data[base + l])
            if (!Number.isFinite(v))
              throw new Error('Invalid token classification score')
            if (v > maxVal) {
              maxVal = v
              maxIdx = l
            }
          }
          const label = id2label[maxIdx]
          if (!label) throw new Error('Invalid token classification output')
          if (label === 'O') continue
          let sumExp = 0
          for (let l = 0; l < numLabels; l += 1) {
            sumExp += Math.exp(Number(data[base + l]) - maxVal)
          }
          entities.push({
            entity: label,
            score: 1 / sumExp,
            index: s,
            word: vocab[tokenId] ?? '',
            start: 0,
            end: 0,
          })
        }
        if (!seen && texts[b].trim())
          throw new Error('Missing classification tokens')
        out.push(entities)
      }
      return out
    } finally {
      logits?.dispose?.()
      inputs.input_ids.dispose?.()
      inputs.attention_mask.dispose?.()
    }
  }
}
