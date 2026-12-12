import { describe, expect, it } from 'bun:test'
import {
  detectText,
  detectPiiOnDevice,
  resolveOnDeviceNerConfig,
  type TokenClassifier,
} from './index'

const runtime = await resolveOnDeviceNerConfig({
  device: 'cpu',
  dtype: 'q8',
  minScore: 0.4,
})
const name = 'Zoë O’Neil-Smith'
const email = 'zoe@example.test'
const line = `${name} | SW1A 1AA | ${email}\n`
const entity = (word: string, start = 0, entity_group = 'GIVEN_NAME') => ({
  word,
  start,
  end: start + word.length,
  score: 0.99,
  entity_group,
})
function counted(classify: TokenClassifier = async () => []): TokenClassifier {
  return Object.assign(classify, { countTokens: (s: string) => s.length })
}
async function sparse() {
  let seeded = false
  return counted(async (input) => {
    const start = input.indexOf('Zoë O’Neil Smith')
    if (start < 0 || seeded) return []
    seeded = true
    return [entity(name, start)]
  })
}

describe('UK review engine', () => {
  it('returns the same audited suggestions and compatibility spans for 50 sparse repeated rows', async () => {
    const text = line.repeat(50)
    const core = await detectText(text, { runtime, load: sparse })
    const local = await detectPiiOnDevice(text, { ...runtime, load: sparse })
    expect(core).toEqual(local)
    expect(local.coverage.completed).toBeGreaterThan(1)
    expect(local.coverage.completed).toBe(local.coverage.planned)
    expect(local.evidence.filter((s) => s.origin === 'repeat')).toHaveLength(49)
    for (const value of [name, 'SW1A 1AA', email]) {
      expect(local.spans.filter((s) => s.text === value)).toHaveLength(50)
      expect(
        local.reviewSpans.filter(
          (s) => s.text === value && s.suggestion === 'redact',
        ),
      ).toHaveLength(50)
    }
    for (const s of local.reviewSpans)
      expect(s.text).toBe(text.slice(s.start, s.end))
  })
  it('projects through sentinels and combines decomposed accents, apostrophes and non-BMP text without changing the source', async () => {
    const person = "Jose\u0301 O'Neill-Jones"
    const text = `📄 ${email} | ${person}\r\n${person.toUpperCase()}`
    const result = await detectPiiOnDevice(text, {
      device: 'cpu',
      load: async () =>
        counted(async (input) => [entity(person, input.indexOf('Jose'))]),
    })
    expect(result.reviewSpans.map((s) => s.text)).toEqual([
      email,
      person,
      person.toUpperCase(),
    ])
  })
  it('does not expand a name into a longer token or across a broken line', async () => {
    const r = await detectPiiOnDevice(`${line}${name}son\nZoë\nO’Neil-Smith`, {
      load: sparse,
    })
    expect(
      r.reviewSpans.filter((s) => s.category === 'person_name'),
    ).toHaveLength(1)
  })
  it('never feeds a split surrogate into the counter or a batch and covers a long OCR-like run', async () => {
    const text = 'a📄'.repeat(3500) + '\r\nSW1A\n1AA'
    const classifier = counted()
    classifier.countTokens = (s) => {
      if (/\p{Cs}/u.test(s)) throw Error()
      return s.length
    }
    const sizes: number[] = []
    classifier.classifyBatch = async (inputs) => {
      sizes.push(inputs.length)
      return inputs.map(() => [])
    }
    const result = await detectPiiOnDevice(text, {
      load: async () => classifier,
    })
    expect(sizes.length).toBeGreaterThan(1)
    expect(Math.max(...sizes)).toBeLessThanOrEqual(8)
    expect(result.reviewSpans.map((s) => s.text)).toContain('SW1A\n1AA')
  })
  it('retains redaction when a lower scoring identifier overlaps a keep-only URL', async () => {
    const text = 'abcdefghi'
    const r = await detectPiiOnDevice(text, {
      load: async () =>
        counted(async () => [
          entity('abcde', 0, 'URL'),
          { ...entity('efghi', 4, 'PHONE'), score: 0.8 },
        ]),
    })
    expect(r.reviewSpans).toMatchObject([{ text, suggestion: 'redact' }])
  })
  it('uses context to exclude court locations and keep a case reference', async () => {
    const text = 'Leeds County Court\nClaim No: ABC-2026-123'
    const r = await detectPiiOnDevice(text, {
      load: async () => counted(async () => [entity('Leeds', 0, 'CITY')]),
    })
    expect(r.reviewSpans).toMatchObject([
      { category: 'case_reference', suggestion: 'keep' },
    ])
  })
  it('reports degraded rules separately and rejects them through the on-device adapter', async () => {
    const load = async () => {
      throw Error('sensitive message')
    }
    const r = await detectText(email, { runtime, load })
    expect(r).toMatchObject({
      status: 'degraded',
      failure: 'model_unavailable',
      partialReview: [{ category: 'email' }],
    })
    expect(r).not.toHaveProperty('spans')
    await expect(detectPiiOnDevice(email, { load })).rejects.toThrow(
      'model_unavailable',
    )
  })
  it('does not present missing counters, unsupported runtime or malformed Unicode as a negative finding', async () => {
    const load = async () => async () => []
    expect((await detectText('x', { runtime, load })).status).toBe(
      'unsupported',
    )
    expect(
      (await detectText('x', { runtime: { ...runtime, minScore: NaN }, load }))
        .status,
    ).toBe('unsupported')
    expect((await detectText('\ud800', { runtime, load })).status).toBe(
      'unsupported',
    )
  })
  it('rejects invalid scores, offsets, token alignment and unknown labels even in a single window', async () => {
    for (const e of [
      { ...entity('a'), score: NaN },
      entity('abc', 9),
      entity('a', 0, 'INVALID'),
      entity(''),
      { word: 'a', entity: 'B-SURNAME', score: 1, start: 0, end: 0, index: 99 },
    ]) {
      const load = async () => counted(async () => [e])
      const r = await detectText('abc', { runtime, load })
      expect(r).toMatchObject({ status: 'failed', failure: 'inference' })
      await expect(detectPiiOnDevice('abc', { load })).rejects.toThrow(
        'inference',
      )
    }
  })
  it('refuses incomplete batches and stops at cancellation between batches', async () => {
    const c = counted()
    c.classifyBatch = async () => []
    const load = async () => c
    const text = line.repeat(300)
    expect(await detectText(text, { runtime, load })).toMatchObject({
      status: 'failed',
      failure: 'inference',
    })
    const a = new AbortController()
    let batches = 0
    c.classifyBatch = async (inputs) => {
      batches++
      return inputs.map(() => [])
    }
    const r = await detectText(text, {
      runtime,
      load,
      signal: a.signal,
      progress(done) {
        if (done) a.abort()
      },
    })
    expect(r).toMatchObject({ status: 'failed', failure: 'cancelled' })
    expect(r.coverage.completed).toBeLessThan(r.coverage.planned)
    expect(batches).toBe(1)
  })
  it('distinguishes empty input from a failed run', async () => {
    expect(await detectText('', { runtime, load: sparse })).toMatchObject({
      status: 'complete',
      reviewSpans: [],
      coverage: { planned: 0, completed: 0 },
    })
  })
  it('completes a later clipped mention at the same start without replacing prior evidence', async () => {
    const text = `${name} | ${name}`
    const r = await detectPiiOnDevice(text, {
      load: async () =>
        counted(async () => [
          entity(name),
          { ...entity('Zoë', name.length + 3), score: 0.65 },
        ]),
    })
    expect(r.reviewSpans.map((s) => s.text)).toEqual([name, name])
    expect(r.evidence.filter((s) => s.origin === 'repeat')).toHaveLength(1)
  })
  it('fails closed on zero token counts and misaligned subwords', async () => {
    const c = counted(async () => [
      {
        word: '##x',
        entity: 'B-SURNAME',
        index: 2,
        start: 0,
        end: 0,
        score: 0.95,
      },
    ])
    c.tokenize = () => ['a', '##x']
    const load = async () => c
    expect((await detectText('abc', { runtime, load })).status).toBe('failed')
    c.countTokens = () => 0
    expect((await detectText('abc', { runtime, load })).status).toBe('failed')
  })
  it('keeps indexed combining marks in the original slice after a supplementary character', async () => {
    const c = counted(async () => [
      {
        word: 'zoe',
        entity: 'B-GIVEN_NAME',
        index: 1,
        start: 0,
        end: 0,
        score: 0.95,
      },
    ])
    c.tokenize = () => ['zoe']
    const r = await detectPiiOnDevice('📄 Zoe\u0301', { load: async () => c })
    expect(r.reviewSpans).toMatchObject([
      { start: 3, end: 7, text: 'Zoe\u0301' },
    ])
  })
})

it('carries title references across Unicode-safe document windows at source offsets', async () => {
  const text =
    'x'.repeat(199999) +
    '📄 AB123456. ' +
    'y'.repeat(5000) +
    ' title number ab123456'
  const result = await detectPiiOnDevice(text, {
    device: 'cpu',
    load: async () =>
      Object.assign(
        async (value: string) => {
          if (/\p{Cs}/u.test(value)) throw Error()
          return []
        },
        { countTokens: () => 1 },
      ),
  })
  expect(
    result.reviewSpans.map(({ category, start, text }) => [
      category,
      start,
      text,
    ]),
  ).toEqual([
    ['government_id', text.indexOf('AB123456'), 'AB123456'],
    ['government_id', text.indexOf('ab123456'), 'ab123456'],
  ])
})
