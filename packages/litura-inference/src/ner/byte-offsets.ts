const bytes = new Map<string, number>()
let escaped = 256
for (let byte = 0; byte < 256; byte++) {
  const printable =
    (byte >= 33 && byte <= 126) || (byte >= 161 && byte <= 172) || byte >= 174
  bytes.set(String.fromCharCode(printable ? byte : escaped++), byte)
}

const encoder = new TextEncoder()

export function byteOffsets(
  text: string,
  tokens: readonly string[],
): readonly (readonly [number, number])[] {
  const source = encoder.encode(text.normalize('NFC'))
  const starts: number[] = []
  const ends: number[] = []
  if (/[^\u0000-\u007f]/u.test(text)) {
    const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' })
    for (const { segment, index } of graphemes.segment(text)) {
      const size = encoder.encode(segment.normalize('NFC')).length
      for (let i = 0; i < size; i++) {
        starts.push(index)
        ends.push(index + segment.length)
      }
    }
  }
  const offsets: [number, number][] = [[0, 0]]
  let cursor = 0
  for (const token of tokens) {
    const from = cursor
    for (const symbol of token) {
      if (cursor >= source.length || bytes.get(symbol) !== source[cursor])
        throw new Error('Unaligned byte token')
      cursor++
    }
    if (cursor === from) throw new Error('Empty byte token')
    const start = token.startsWith('Ġ') && token.length > 1 ? from + 1 : from
    offsets.push([starts[start] ?? start, ends[cursor - 1] ?? cursor])
  }
  if (cursor !== source.length)
    throw new Error('Incomplete byte token sequence')
  return offsets
}
