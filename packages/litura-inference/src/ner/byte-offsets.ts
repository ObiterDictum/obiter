const byteOfSymbol = new Map<string, number>()
let escaped = 256
for (let byte = 0; byte < 256; byte++) {
  const printable =
    (byte >= 33 && byte <= 126) || (byte >= 161 && byte <= 172) || byte >= 174
  byteOfSymbol.set(String.fromCharCode(printable ? byte : escaped++), byte)
}

const encoder = new TextEncoder()
const WHITESPACE_BYTES = new Set(encoder.encode(' \t\r\n'))

function tokenBytes(token: string): number[] {
  return [...token].flatMap((symbol) => {
    const byte = byteOfSymbol.get(symbol)
    return byte === undefined ? [...encoder.encode(symbol)] : [byte]
  })
}

export function byteOffsets(
  text: string,
  tokens: readonly string[],
): readonly (readonly [number, number])[] {
  const source = encoder.encode(text.normalize('NFC'))
  const starts: number[] = []
  const ends: number[] = []
  if (/\P{ASCII}/u.test(text)) {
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
    const expected = tokenBytes(token)
    if (expected.length === 0) throw new Error('Empty byte token')
    while (
      source[cursor] !== expected[0] &&
      WHITESPACE_BYTES.has(source[cursor])
    )
      cursor++
    const from = cursor
    for (const byte of expected) {
      if (source[cursor] !== byte) throw new Error('Unaligned byte token')
      cursor++
    }
    const start = token.startsWith('Ġ') && token.length > 1 ? from + 1 : from
    offsets.push([starts[start] ?? start, ends[cursor - 1] ?? cursor])
  }
  while (WHITESPACE_BYTES.has(source[cursor])) cursor++
  if (cursor !== source.length)
    throw new Error('Incomplete byte token sequence')
  return offsets
}
