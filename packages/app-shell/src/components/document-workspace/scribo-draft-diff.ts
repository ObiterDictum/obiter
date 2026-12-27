export type WordRun = { kind: 'same' | 'removed' | 'added'; text: string }

export function wordDiff(before: string, after: string): WordRun[] {
  if (before === after) return [{ kind: 'same', text: after }]
  const left = wordTokens(before)
  const right = wordTokens(after)
  if (left.length * right.length > 250_000) {
    return [
      ...(before ? [{ kind: 'removed' as const, text: before }] : []),
      ...(after ? [{ kind: 'added' as const, text: after }] : []),
    ]
  }
  const width = right.length + 1
  const costs = new Uint32Array((left.length + 1) * width)
  for (let j = 1; j <= right.length; j += 1) costs[j] = j
  for (let i = 1; i <= left.length; i += 1) {
    costs[i * width] = i
    for (let j = 1; j <= right.length; j += 1) {
      costs[i * width + j] = Math.min(
        (costs[(i - 1) * width + j - 1] ?? 0) +
          (left[i - 1] === right[j - 1] ? 0 : 1),
        (costs[(i - 1) * width + j] ?? 0) + 1,
        (costs[i * width + j - 1] ?? 0) + 1,
      )
    }
  }
  let i = left.length
  let j = right.length
  const reversed: WordRun[] = []
  const add = (kind: WordRun['kind'], text: string) => {
    if (!text) return
    const last = reversed[reversed.length - 1]
    if (last && last.kind === kind) last.text = text + last.text
    else reversed.push({ kind, text })
  }
  while (i > 0 || j > 0) {
    const cost = costs[i * width + j] ?? 0
    if (
      i > 0 &&
      j > 0 &&
      left[i - 1] === right[j - 1] &&
      cost === (costs[(i - 1) * width + j - 1] ?? 0)
    ) {
      if (cost === (costs[i * width + j - 1] ?? 0) + 1) {
        add('added', right[j - 1] ?? '')
        j -= 1
      } else {
        add('same', right[j - 1] ?? '')
        i -= 1
        j -= 1
      }
    } else if (
      i > 0 &&
      j > 0 &&
      cost === (costs[(i - 1) * width + j - 1] ?? 0) + 1
    ) {
      add('added', right[j - 1] ?? '')
      add('removed', left[i - 1] ?? '')
      i -= 1
      j -= 1
    } else if (i > 0 && cost === (costs[(i - 1) * width + j] ?? 0) + 1) {
      add('removed', left[i - 1] ?? '')
      i -= 1
    } else {
      add('added', right[j - 1] ?? '')
      j -= 1
    }
  }
  return reversed.reverse()
}

function wordTokens(text: string) {
  return (
    text.match(
      /\s+|[\p{L}\p{M}\p{N}]+(?:[’'][\p{L}\p{M}\p{N}]+)*|[^\s\p{L}\p{M}\p{N}]+/gu,
    ) ?? []
  )
}
