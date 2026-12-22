import { describe, expect, it } from 'bun:test'
import {
  detectNer,
  NER_DEFAULT_CHUNK_TOKENS,
  type TokenClassifier,
} from './classifier'

function aggregated(
  label: string,
  start: number,
  end: number,
  score = 0.9,
) {
  return { entity_group: label, score, start, end, word: label }
}

describe('detectNer', () => {
  it('uses the configured token budget for long input windows', async () => {
    const windowLengths: number[] = []
    const classifier: TokenClassifier = async (window) => {
      windowLengths.push(window.length)
      return []
    }
    classifier.countTokens = (value) => value.length

    await detectNer('a'.repeat(250), classifier, 0.4, 100)

    expect(windowLengths.length).toBeGreaterThan(1)
    expect(Math.max(...windowLengths)).toBeLessThanOrEqual(100)
  })

  it('preserves exact first, middle and final offsets across a long document', async () => {
    const markers = ['FIRST', 'MIDDLE', 'FINAL']
    const text = `FIRST${'a'.repeat(240)}MIDDLE${'b'.repeat(340)}FINAL`
    let calls = 0
    const classifier: TokenClassifier = async (window) => {
      calls++
      return markers.flatMap((marker) => {
        const start = window.indexOf(marker)
        return start < 0
          ? []
          : [
              {
                entity_group: 'PHONE',
                score: 0.99,
                start,
                end: start + marker.length,
                word: marker,
              },
            ]
      })
    }
    classifier.countTokens = (value) => value.length

    const spans = await detectNer(text, classifier, 0.4, 200)

    expect(calls).toBeGreaterThan(3)
    expect(spans.map(({ start, end, text: value }) => ({ start, end, value })))
      .toEqual(
        markers.map((marker) => {
          const start = text.indexOf(marker)
          return { start, end: start + marker.length, value: marker }
        }),
      )
  })

  it('retains overlap across hard-split default-sized segments', async () => {
    const entity = 'ENTITY'
    const start = NER_DEFAULT_CHUNK_TOKENS - 3
    const text = `${'a'.repeat(start)}${entity}${'b'.repeat(NER_DEFAULT_CHUNK_TOKENS)}`
    const classifier: TokenClassifier = async (window) => {
      const entityStart = window.indexOf(entity)
      return entityStart < 0
        ? []
        : [
            {
              entity_group: 'PHONE',
              score: 0.99,
              start: entityStart,
              end: entityStart + entity.length,
              word: entity,
            },
          ]
    }
    classifier.countTokens = (value) => value.length

    const spans = await detectNer(text, classifier)

    expect(spans).toEqual([
      expect.objectContaining({
        start,
        end: start + entity.length,
        text: entity,
      }),
    ])
  })

  it('does not glue a surname across a newline into a heading word', async () => {
    const text = 'Jones\nLaw and software'
    const classifier: TokenClassifier = async () => [
      {
        entity_group: 'PERSON',
        score: 0.92,
        start: 0,
        end: 5,
        word: 'Jones',
      },
    ]

    const spans = await detectNer(text, classifier)

    expect(spans).toHaveLength(1)
    expect(spans[0]?.text).toBe('Jones')
    expect(spans[0]?.end).toBe(5)
  })

  it('keeps overlapping detections from separate windows as contributors', async () => {
    const text =
      'alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima ' +
      'mike november oscar papa quebec romeo sierra tango uniform victor whiskey ' +
      'xray yankee zulu'
    let cursor = 0
    let call = 0
    const classifier: TokenClassifier = async (window) => {
      const at = text.indexOf(window, cursor)
      if (at < 0) throw new Error('classifier window not found in source')
      cursor = at + 1
      const index = call++
      const emit = (
        entity_group: string,
        score: number,
        start: number,
        end: number,
      ) => ({
        entity_group,
        score,
        start: start - at,
        end: end - at,
        word: entity_group,
      })
      if (index === 0) return [emit('URL', 0.95, 50, 70)]
      if (index === 1) return [emit('PERSON', 0.5, 63, 86)]
      return []
    }
    classifier.countTokens = (value) => value.length

    const spans = await detectNer(text, classifier, 0.4, 100)

    expect(spans.map(({ start, end, label }) => ({ start, end, label }))).toEqual(
      [
        { start: 50, end: 70, label: 'URL' },
        { start: 63, end: 86, label: 'PERSON' },
      ],
    )
  })

  it('scans the whole input as one window when the classifier has no token counter', async () => {
    const windows: string[] = []
    const classifier: TokenClassifier = async (window) => {
      windows.push(window)
      return []
    }
    const raw = 'a'.repeat(5000)

    await detectNer(raw, classifier, 0.4, 100)

    expect(windows).toEqual([raw])
  })

  it('sizes windows by the model token count rather than by characters', async () => {
    const lengths: number[] = []
    const classifier: TokenClassifier = async (window) => {
      lengths.push(window.length)
      return []
    }
    classifier.countTokens = (value) => value.length * 2

    await detectNer('a'.repeat(250), classifier, 0.4, 100)

    expect(lengths.length).toBeGreaterThan(1)
    expect(Math.max(...lengths)).toBeLessThanOrEqual(50)
  })

  it('keeps an entity on a window seam whole inside a neighbouring window', async () => {
    const raw = `${'p'.repeat(40)} John Smith ${'q'.repeat(100)}`
    const classifier: TokenClassifier = async (window) => {
      const at = window.indexOf('John Smith')
      return at < 0
        ? []
        : [aggregated('PERSON', at, at + 'John Smith'.length)]
    }
    classifier.countTokens = (value) => value.length

    const spans = await detectNer(raw, classifier, 0.4, 50)

    expect(spans.map((span) => span.text)).toEqual(['John Smith'])
  })

  it('never cuts a word at a window boundary', async () => {
    const raw = 'alpha bravo charlie delta echo foxtrot golf hotel india'
    const windows: string[] = []
    const classifier: TokenClassifier = async (window) => {
      windows.push(window)
      return []
    }
    classifier.countTokens = (value) => value.length

    await detectNer(raw, classifier, 0.4, 20)

    expect(windows.length).toBeGreaterThan(1)
    let cursor = 0
    for (const window of windows) {
      const at = raw.indexOf(window, cursor)
      cursor = at + 1
      expect(at).toBeGreaterThanOrEqual(0)
      expect(at === 0 || raw[at - 1] === ' ').toBe(true)
      const end = at + window.length
      expect(end === raw.length || raw[end - 1] === ' ').toBe(true)
    }
  })

  it('covers the whole input with its windows so no text is skipped', async () => {
    const raw = 'alpha bravo charlie delta echo foxtrot golf hotel india'
    const windows: string[] = []
    const classifier: TokenClassifier = async (window) => {
      windows.push(window)
      return []
    }
    classifier.countTokens = (value) => value.length

    await detectNer(raw, classifier, 0.4, 20)

    let cursor = 0
    const starts = windows.map((window) => {
      const at = raw.indexOf(window, cursor)
      cursor = at + 1
      return at
    })
    expect(starts[0]).toBe(0)
    for (let index = 1; index < starts.length; index++) {
      expect(starts[index]).toBeLessThanOrEqual(
        starts[index - 1]! + windows[index - 1]!.length,
      )
    }
    const last = starts.length - 1
    expect(starts[last]! + windows[last]!.length).toBe(raw.length)
  })

  it('runs windows one at a time because one model session cannot take concurrent inference', async () => {
    let inFlight = 0
    let peak = 0
    const classifier: TokenClassifier = async () => {
      inFlight++
      peak = Math.max(peak, inFlight)
      await new Promise((resolve) => setTimeout(resolve, 1))
      inFlight--
      return []
    }
    classifier.countTokens = (value) => value.length

    await detectNer('word '.repeat(40), classifier, 0.4, 20)

    expect(peak).toBe(1)
  })

  it('collapses an exact duplicate detected in two overlapping windows', async () => {
    const raw = 'word0 word1 word2 word3 word4 word5 word6'
    const classifier: TokenClassifier = async (window) => {
      const at = window.indexOf('word2')
      return at < 0 ? [] : [aggregated('PHONE', at, at + 5)]
    }
    classifier.countTokens = (value) => value.length

    const spans = await detectNer(raw, classifier, 0.4, 30)

    expect(spans).toEqual([
      expect.objectContaining({ start: 12, end: 17, text: 'word2' }),
    ])
  })

  it('asks the pipeline for simple aggregation', async () => {
    let received: unknown
    const classifier: TokenClassifier = async (_window, options) => {
      received = options
      return []
    }

    await detectNer('text', classifier)

    expect(received).toEqual({ aggregation_strategy: 'simple' })
  })

  it('fails on a label it does not know instead of dropping the detection', async () => {
    const detection = detectNer('born 1970', async () => [
      aggregated('DATE', 5, 9),
    ])

    await expect(detection).rejects.toThrow('Unrecognised model label: DATE')
  })

  it('fails when a batched model result leaves out a window', async () => {
    const classifier: TokenClassifier = async () => []
    classifier.countTokens = (value) => value.length
    classifier.classifyBatch = async (texts) => texts.slice(1).map(() => [])

    await expect(
      detectNer('word '.repeat(40), classifier, 0.4, 20),
    ).rejects.toThrow('skipped part of the text')
  })

  it('keeps one number whole when the model spreads it over reference labels', async () => {
    const text = 'Account 1234 5678 closed'
    const spans = await detectNer(text, async () => [
      { entity: 'B-BANK_ACCOUNT', score: 0.9, labelScore: 0.3, start: 0, end: 0, word: '1234' },
      { entity: 'I-CASE_REFERENCE', score: 0.9, labelScore: 0.2, start: 0, end: 0, word: '56' },
      { entity: 'I-BANK_ACCOUNT', score: 0.9, labelScore: 0.3, start: 0, end: 0, word: '78' },
    ])

    expect(spans).toEqual([
      expect.objectContaining({ label: 'BANK_ACCOUNT', text: '1234 5678' }),
    ])
  })

  it('does not join a person to a neighbouring reference', async () => {
    const text = 'Jane 1234'
    const spans = await detectNer(text, async () => [
      { entity: 'B-PERSON', score: 0.9, start: 0, end: 0, word: 'jane' },
      { entity: 'I-CASE_REFERENCE', score: 0.9, start: 0, end: 0, word: '1234' },
    ])

    expect(spans.map(({ label, text: found }) => [label, found])).toEqual([
      ['PERSON', 'Jane'],
      ['CASE_REFERENCE', '1234'],
    ])
  })

  it('covers the whole word when the model marks only part of a name', async () => {
    const text = 'Signed by Özdemir today'
    const spans = await detectNer(text, async () => [
      aggregated('PERSON', 12, 15),
    ])

    expect(spans.map((span) => span.text)).toEqual(['Özdemir'])
  })

  it('drops a detection below the minimum score', async () => {
    const spans = await detectNer(
      'call 123',
      async () => [aggregated('PHONE', 5, 8, 0.3)],
      0.4,
    )

    expect(spans).toEqual([])
  })

  it('drops a zero-width detection', async () => {
    const spans = await detectNer('abc', async () => [
      aggregated('PHONE', 1, 1),
    ])

    expect(spans).toEqual([])
  })

  it('returns a kept-class detection so the policy layer can shield it', async () => {
    const spans = await detectNer('Leeds', async () => [
      aggregated('ADDRESS', 0, 5),
    ])

    expect(spans.map((span) => span.label)).toEqual(['ADDRESS'])
  })

  it('keeps offsets aligned when a hyphen is folded to a space before inference', async () => {
    const raw = 'tel 0123-456-7890 end'
    const classifier: TokenClassifier = async (window) => {
      const at = window.indexOf('0123 456 7890')
      return at < 0 ? [] : [aggregated('PHONE', at, at + 13)]
    }

    const spans = await detectNer(raw, classifier)

    expect(spans[0]).toMatchObject({
      start: 4,
      end: 17,
      text: '0123-456-7890',
    })
  })

  it('extends a span with a matching I token even when the separator is not a name connector', async () => {
    const classifier: TokenClassifier = async () => [
      { entity: 'B-PERSON', score: 0.9, start: 0, end: 0, word: 'john' },
      { entity: 'I-PERSON', score: 0.9, start: 0, end: 0, word: 'smith' },
    ]

    const spans = await detectNer('john/smith', classifier)

    expect(spans).toEqual([
      expect.objectContaining({ start: 0, end: 10, text: 'john/smith' }),
    ])
  })

  it('recovers the raw offset of an accented name from the folded projection', async () => {
    const classifier: TokenClassifier = async () => [
      { entity: 'B-PERSON', score: 0.9, start: 0, end: 0, word: 'jose' },
    ]

    const spans = await detectNer('José called', classifier)

    expect(spans[0]).toMatchObject({ start: 0, end: 4, text: 'José' })
  })

  it("keeps a name's raw offsets exact when an emoji follows it", async () => {
    const classifier: TokenClassifier = async () => [
      { entity: 'B-PERSON', score: 0.9, start: 0, end: 0, word: 'jane' },
      { entity: 'B-PERSON', score: 0.9, start: 0, end: 0, word: 'smith' },
    ]

    const spans = await detectNer('Jane😀 Smith', classifier)

    expect(spans.map(({ start, end, text }) => ({ start, end, text }))).toEqual([
      { start: 0, end: 4, text: 'Jane' },
      { start: 7, end: 12, text: 'Smith' },
    ])
  })

  it("keeps a name's raw offsets exact when an emoji precedes it", async () => {
    const classifier: TokenClassifier = async () => [
      { entity: 'B-PERSON', score: 0.9, start: 0, end: 0, word: 'jane' },
    ]

    const spans = await detectNer('😀 Jane', classifier)

    expect(spans.map(({ start, end, text }) => ({ start, end, text }))).toEqual([
      { start: 3, end: 7, text: 'Jane' },
    ])
  })

  it("keeps an accented name's raw offsets exact when an emoji follows it", async () => {
    const classifier: TokenClassifier = async () => [
      { entity: 'B-PERSON', score: 0.9, start: 0, end: 0, word: 'jose' },
    ]

    const spans = await detectNer('José😀', classifier)

    expect(spans.map(({ start, end, text }) => ({ start, end, text }))).toEqual([
      { start: 0, end: 4, text: 'José' },
    ])
  })

  it('resolves a repeated substring through the token index instead of the first match', async () => {
    const classifier: TokenClassifier = async () => [
      {
        entity: 'B-PHONE',
        score: 0.9,
        start: 0,
        end: 0,
        word: '123',
        index: 4,
      },
    ]
    classifier.tokenize = (value) => value.split(' ')

    const spans = await detectNer('the 123 then 123', classifier)

    expect(spans).toEqual([
      expect.objectContaining({ start: 13, end: 16, text: '123' }),
    ])
  })

  it('bridges a full stop only across a single-letter initial', async () => {
    const initial = await detectNer('J. R. Smith', async () => [
      aggregated('PERSON', 0, 1),
      aggregated('PERSON', 3, 4),
    ])
    const word = await detectNer('Garcia. I', async () => [
      aggregated('PERSON', 0, 6),
      aggregated('PERSON', 8, 9),
    ])

    expect(initial.map((span) => span.text)).toEqual(['J. R'])
    expect(word.map((span) => span.text)).toEqual(['Garcia', 'I'])
  })

  it('extends a name left across a one-letter initial but not a title', async () => {
    const initial = await detectNer('J. Smith', async () => [
      aggregated('PERSON', 3, 8),
    ])
    const title = await detectNer('Dr. Smith', async () => [
      aggregated('PERSON', 4, 9),
    ])

    expect(initial[0]).toMatchObject({ start: 0, end: 8, text: 'J. Smith' })
    expect(title[0]).toMatchObject({ start: 4, end: 9, text: 'Smith' })
  })

  it('never extends a name rightwards across a full stop', async () => {
    const spans = await detectNer('Chen. After', async () => [
      aggregated('PERSON', 0, 4),
    ])

    expect(spans[0]).toMatchObject({ start: 0, end: 4, text: 'Chen' })
  })

  it('does not extend a name into a title or heading word', async () => {
    const spans = await detectNer('Smith Ltd', async () => [
      aggregated('PERSON', 0, 5),
    ])

    expect(spans[0]).toMatchObject({ start: 0, end: 5, text: 'Smith' })
  })

  it.each(['Jane Example', 'Jane Whitfield', "Sarah O'Neill", 'Bob van der Berg', 'Jane Van Dijkstra'])(
    'recovers an unlabelled surname in %s',
    async (name) => {
      const spans = await detectNer(`${name} gave evidence.`, async () => [
        aggregated('PERSON', 0, name.indexOf(' ')),
      ])
      expect(spans).toMatchObject([{ start: 0, end: name.length, text: name }])
    },
  )

  it('completes a surname clipped at a subword boundary and joins the given name', async () => {
    const spans = await detectNer('Oliver Hedgerow signed.', async () => [
      aggregated('PERSON', 0, 6),
      aggregated('PERSON', 7, 12, 0.57),
    ])
    expect(spans).toMatchObject([{ start: 0, end: 15, text: 'Oliver Hedgerow' }])
  })

  it('does not swallow titles, organisation suffixes or other detections', async () => {
    const text = 'Justice Smith; Jane Smith LLP; Jane Bristol; Jane Court'
    const jane = text.indexOf('Jane')
    const secondJane = text.indexOf('Jane', jane + 1)
    const thirdJane = text.lastIndexOf('Jane')
    const spans = await detectNer(text, async () => [
      aggregated('PERSON', 8, 13),
      aggregated('PERSON', jane, jane + 4),
      aggregated('PERSON', secondJane, secondJane + 4),
      aggregated('ADDRESS', secondJane + 5, secondJane + 12),
      aggregated('PERSON', thirdJane, thirdJane + 4),
    ])
    expect(spans.map((span) => span.text)).toEqual(['Smith', 'Jane', 'Jane', 'Bristol', 'Jane'])
  })

  it('recovers an unlabelled name on a short labelled line once the surname is corroborated', async () => {
    const text = 'Header: Alice Example\n\nBody: Jane Example\n\nTable: Sarah Example\n\nFooter: Bob Example'
    const spans = await detectNer(text, async () =>
      ['Jane', 'Sarah', 'Bob'].map((name) => {
        const start = text.indexOf(name)
        return aggregated('PERSON', start, start + name.length, 0.74)
      }),
    )
    expect(spans.map((span) => span.text)).toEqual([
      'Alice Example', 'Jane Example', 'Sarah Example', 'Bob Example',
    ])
    expect(spans.every((span) => text.slice(span.start, span.end) === span.text)).toBe(true)
  })

  it('finds hard-split overlap boundaries in logarithmic token-count calls', async () => {
    const text = 'x'.repeat(2500)
    let countCalls = 0
    const classifier: TokenClassifier = async () => []
    classifier.countTokens = (value) => {
      countCalls += 1
      return value.length
    }

    await detectNer(text, classifier, 0.4, 400)

    expect(countCalls).toBeLessThan(200)
  })

  it('orders batched windows by length while returning spans sorted by document offset', async () => {
    const prefix = `${'word '.repeat(250)}`
    const tail = 'Alice'
    const text = `${prefix}${tail}`
    const batchLengths: number[][] = []
    const classifier: TokenClassifier & {
      classifyBatch?: (texts: string[]) => Promise<Array<Array<ReturnType<typeof aggregated>>>>
    } = async () => []
    classifier.countTokens = (value) => value.trim().split(/\s+/).filter(Boolean).length
    classifier.classifyBatch = async (texts) => {
      batchLengths.push(texts.map((item) => item.length))
      return texts.map((item) => {
        const index = item.indexOf('Alice')
        return index === -1 ? [] : [aggregated('PERSON', index, index + 5, 0.95)]
      })
    }

    const spans = await detectNer(text, classifier, 0.4, 120)

    expect(batchLengths.length).toBeGreaterThan(0)
    for (const lengths of batchLengths) {
      for (let i = 1; i < lengths.length; i += 1) {
        expect(lengths[i - 1]!).toBeGreaterThanOrEqual(lengths[i]!)
      }
    }
    expect(spans).toEqual([
      expect.objectContaining({
        text: 'Alice',
        start: prefix.length,
        end: text.length,
      }),
    ])
  })

  it('decodes BPE subwords with Ġ word-start prefixes to exact raw character offsets', async () => {
    const text = 'Claimant Jonathan Ashworth attended.'
    const tokens = ['Claim', 'ant', '\u0120Jonathan', '\u0120Ash', 'worth', '\u0120attended', '.']
    const classifier: TokenClassifier = async () => [
      { entity: 'B-PERSON', score: 0.96, index: 3, word: '\u0120Jonathan', start: 0, end: 0 },
      { entity: 'B-PERSON', score: 0.94, index: 4, word: '\u0120Ash', start: 0, end: 0 },
      { entity: 'B-PERSON', score: 0.92, index: 5, word: 'worth', start: 0, end: 0 },
    ]
    classifier.tokenize = () => tokens

    const spans = await detectNer(text, classifier)

    expect(spans).toEqual([
      expect.objectContaining({
        label: 'PERSON',
        text: 'Jonathan Ashworth',
        start: text.indexOf('Jonathan'),
        end: text.indexOf('Ashworth') + 'Ashworth'.length,
      }),
    ])
  })

  it('decodes SentencePiece subwords with ▁ prefixes to exact raw character offsets', async () => {
    const text = 'Contact Claire O\u2019Connor today.'
    const tokens = ['\u2581Contact', '\u2581Claire', '\u2581O', '\u2019', 'Connor', '\u2581today', '.']
    const classifier: TokenClassifier = async () => [
      { entity: 'B-PERSON', score: 0.95, index: 2, word: '\u2581Claire', start: 0, end: 0 },
      { entity: 'B-PERSON', score: 0.93, index: 3, word: '\u2581O', start: 0, end: 0 },
      { entity: 'I-PERSON', score: 0.91, index: 4, word: '\u2019', start: 0, end: 0 },
      { entity: 'I-PERSON', score: 0.92, index: 5, word: 'Connor', start: 0, end: 0 },
    ]
    classifier.tokenize = () => tokens

    const spans = await detectNer(text, classifier)

    expect(spans).toEqual([
      expect.objectContaining({
        label: 'PERSON',
        text: 'Claire O\u2019Connor',
        start: text.indexOf('Claire'),
        end: text.indexOf('O\u2019Connor') + 'O\u2019Connor'.length,
      }),
    ])
  })
})
