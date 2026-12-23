import { EXTEND_SCORE } from './span-repair'

export interface RawEntity {
  readonly entity_group?: string
  readonly entity?: string
  readonly score: number
  readonly labelScore?: number
  readonly start: number
  readonly end: number
  readonly word: string
  readonly index?: number
}

export type TokenCounter = (text: string) => number

export interface TokenClassificationOptions {
  readonly aggregation_strategy?: 'simple' | 'first' | 'max'
}

export interface TokenClassifier {
  (text: string, options?: TokenClassificationOptions): Promise<RawEntity[]>
  classifyBatch?: (
    texts: string[],
    options?: TokenClassificationOptions,
  ) => Promise<RawEntity[][]>
  countTokens?: TokenCounter
  tokenize?: (text: string) => readonly string[]
  tokenOffsets?: (text: string) => readonly (readonly [number, number])[]
}

export interface DirectTensor {
  readonly dims: readonly number[]
  readonly data: ArrayLike<number | bigint>
  readonly dispose?: () => void
}

export interface DirectTokenClassificationPipeline {
  (input: string, options?: TokenClassificationOptions): Promise<RawEntity[]>
  (
    input: string[],
    options?: TokenClassificationOptions,
  ): Promise<RawEntity[][]>
  readonly tokenizer?: {
    (
      texts: string[],
      options: { padding: true; truncation: true; return_tensors: 'pt' },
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
): (texts: string[]) => Promise<RawEntity[][]> {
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
    throw new Error('The redaction model or its tokenizer did not load.')
  }
  const outsideIndex = Object.entries(id2label).find(
    ([, label]) => label === 'O',
  )?.[0]
  if (outsideIndex === undefined) {
    throw new Error('The redaction model config has no outside label.')
  }
  const outside = Number(outsideIndex)
  const specialIds = new Set(tokenizer.all_special_ids ?? [])
  return async (texts: string[]): Promise<RawEntity[][]> => {
    const inputs = tokenizer(texts, {
      padding: true,
      truncation: true,
      return_tensors: 'pt',
    })
    let logits: DirectTensor | undefined
    try {
      const result = await model(inputs)
      logits = result.logits
      const batchSize = logits.dims[0] ?? 0
      const seqLen = logits.dims[1] ?? 0
      const numLabels = logits.dims[2] ?? 0
      const data = logits.data
      const inputIds = inputs.input_ids.data
      const attn = inputs.attention_mask.data
      const out: RawEntity[][] = []
      for (let b = 0; b < batchSize; b += 1) {
        const entities: RawEntity[] = []
        for (let s = 0; s < seqLen; s += 1) {
          const flatIdx = b * seqLen + s
          if (Number(attn[flatIdx]) === 0) continue
          const tokenId = Number(inputIds[flatIdx])
          if (specialIds.has(tokenId)) continue
          const base = flatIdx * numLabels
          let peak = -Infinity
          for (let l = 0; l < numLabels; l += 1) {
            peak = Math.max(peak, Number(data[base + l]))
          }
          let total = 0
          let best = -1
          let bestWeight = 0
          for (let l = 0; l < numLabels; l += 1) {
            const weight = Math.exp(Number(data[base + l]) - peak)
            total += weight
            if (l !== outside && weight > bestWeight) {
              best = l
              bestWeight = weight
            }
          }
          const label = id2label[best]
          const outsideWeight = Math.exp(Number(data[base + outside]) - peak)
          const score = 1 - outsideWeight / total
          if (label === undefined || score < EXTEND_SCORE) continue
          entities.push({
            entity: label,
            score,
            labelScore: bestWeight / total,
            index: s,
            word: vocab[tokenId] ?? '',
            start: 0,
            end: 0,
          })
        }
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
