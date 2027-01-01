import { describe, expect, it } from 'bun:test'
import { supplementSpans } from './index'
import type { RedactionSpan } from './types'

const legalText = `Jane Smith of 10 Downing Street emailed jane.smith@example.com about matter CR-2024-00123. Her NI number is QQ 12 34 56 C. Smith & Jones Solicitors LLP act for the claimant.`

function byCategory(spans: RedactionSpan[]) {
  const groups: Record<string, string[]> = {}
  for (const span of spans) (groups[span.category] ??= []).push(span.text)
  return groups
}

describe('UK supplement — existing patterns', () => {
  it('detects UK legal supplement spans', () => {
    const spans = supplementSpans(legalText)
    expect(spans.map((span) => span.category)).toEqual(
      expect.arrayContaining([
        'national_insurance',
        'case_reference',
        'organisation_name',
      ]),
    )
  })

  it('assigns suggested actions from the category map', () => {
    const spans = supplementSpans('reach me at jane.smith@example.com')
    expect(spans[0]?.suggestion).toBe('redact')
    expect(spans[0]?.source).toBe('uk_supplement')
    expect(spans[0]?.confidence).toBe('high')
  })
})

describe('UK supplement — email', () => {
  it('matches standard addresses with dots, plus and hyphens in the local part', () => {
    const spans = supplementSpans(
      'Contact j.smith+tag@law-firm.co.uk or info@chambers.com.',
    )
    expect(spans.map((span) => ({ t: span.text, c: span.category }))).toEqual([
      { t: 'j.smith+tag@law-firm.co.uk', c: 'email' },
      { t: 'info@chambers.com', c: 'email' },
    ])
    expect(spans.every((span) => span.confidence === 'high')).toBe(true)
  })
})

describe('UK supplement — postcode', () => {
  it('matches one- and two-letter outward codes, spaced as in real legal text', () => {
    const spans = supplementSpans(
      'Based at LE4 5AB; court at SW1A 1AA; box at M1 1AE and W1A 0AX.',
    )
    const matched = spans
      .filter((span) => span.category === 'address')
      .map((span) => span.text)
    expect(matched).toEqual(['LE4 5AB', 'SW1A 1AA', 'M1 1AE', 'W1A 0AX'])
  })

  it('matches a postcode written without the separating space', () => {
    const spans = supplementSpans('Postcode LE45AB.')
    expect(
      spans
        .filter((span) => span.category === 'address')
        .map((span) => span.text),
    ).toEqual(['LE45AB'])
  })
})

describe('UK supplement — IBAN', () => {
  it('matches a GB IBAN with and without inter-group spaces as one span', () => {
    const compact = supplementSpans('IBAN GB29NWBK60161331926819 end.')
    expect(
      compact.find((span) => span.category === 'account_number')?.text,
    ).toBe('GB29NWBK60161331926819')

    const spaced = supplementSpans('IBAN GB29 NWBK 6016 1331 9268 19 end.')
    expect(
      spaced.find((span) => span.category === 'account_number')?.text,
    ).toBe('GB29 NWBK 6016 1331 9268 19')
    expect(
      spaced.filter((span) => span.category === 'account_number'),
    ).toHaveLength(1)
  })
})

describe('UK supplement — phone', () => {
  it('matches +44 international, mobile (07…) and geographic (020 …) forms', () => {
    const spans = supplementSpans(
      'Call +44 20 7946 0958 or 07700 900482 or 01632 960123.',
    )
    const phones = spans
      .filter((span) => span.category === 'phone')
      .map((span) => span.text)
    expect(phones).toEqual(['+44 20 7946 0958', '07700 900482', '01632 960123'])
    expect(spans.every((span) => span.confidence === 'medium')).toBe(true)
  })

  it('tolerates hyphenation and the (0) trunk form', () => {
    const spans = supplementSpans('Tel +44-(0)20-7946-0958.')
    expect(spans.find((span) => span.category === 'phone')?.text).toBe(
      '+44-(0)20-7946-0958',
    )
  })
})

describe('UK supplement — date of birth (context-gated)', () => {
  const formats = [
    '12 March 1979',
    '12th March 1979',
    '12/03/1979',
    '12-03-1979',
    '1979-03-12',
  ] as const

  for (const date of formats) {
    it(`redacts ${date} after a date-of-birth cue`, () => {
      const prefix = 'My date of birth is '
      const spans = supplementSpans(`${prefix}${date}`)
      const dob = spans.find((span) => span.category === 'date')
      expect(dob?.text).toBe(date)
      expect(dob?.suggestion).toBe('redact')
      expect(dob?.start).toBe(prefix.length)
      expect(dob?.end).toBe(prefix.length + date.length)
    })
  }
})

describe('UK supplement — bank details (context-gated)', () => {
  it('matches sort code only near a "sort code" cue, in dash and space forms', () => {
    const dash = supplementSpans('Sort code: 12-34-56 for payments.')
    expect(dash.find((span) => span.category === 'account_number')?.text).toBe(
      '12-34-56',
    )

    const space = supplementSpans('her sort code is 12 34 56.')
    expect(space.find((span) => span.category === 'account_number')?.text).toBe(
      '12 34 56',
    )
  })

  it('matches account number only near an "account number" / "a/c" cue', () => {
    const cue = supplementSpans('Account number 12345678 for costs.')
    expect(cue.find((span) => span.category === 'account_number')?.text).toBe(
      '12345678',
    )

    const ac = supplementSpans('a/c 87654321 please.')
    expect(ac.find((span) => span.category === 'account_number')?.text).toBe(
      '87654321',
    )
  })
})

describe('UK supplement — negatives (new patterns must never trigger)', () => {
  const newCategories = ['email', 'phone', 'account_number'] as const

  const neutral = [
    '[2024] UKSC 12',
    '[2024] EWCA Civ 123',
    '12/07/2026',
    '15 March 2024',
    'CR-2024-00123',
    '2024/ABC/0123',
    'damages of £12,345,678',
  ]

  for (const text of neutral) {
    it(`does not fire new patterns on neutral legal prose: "${text}"`, () => {
      const fired = supplementSpans(text).filter((span) =>
        (newCategories as readonly string[]).includes(span.category),
      )
      expect(fired).toEqual([])
    })
  }
})

describe('UK supplement — realistic mixed-PII paragraph', () => {
  it('detects UK and international company names including Limited, uppercase CHAMBERS/SOLICITORS, hyphenated, and connector forms with redact suggestion', () => {
    const text =
      'Contracts were signed with Acme Holdings Limited, Rolls-Royce Holdings plc, Bank of Scotland PLC, Northgate Services Ltd., LPC CHAMBERS, and Apex Ventures Inc.'
    const orgs = supplementSpans(text).filter(
      (s) => s.category === 'organisation_name',
    )
    expect(orgs.map((s) => s.text)).toEqual([
      'Acme Holdings Limited',
      'Rolls-Royce Holdings plc',
      'Bank of Scotland PLC',
      'Northgate Services Ltd',
      'LPC CHAMBERS',
      'Apex Ventures Inc',
    ])
    expect(orgs.every((s) => s.suggestion === 'redact')).toBe(true)
  })
})

describe('review fix — phone constrained to real UK numbering shapes', () => {
  it('tolerates the (0) trunk form and hyphenation', () => {
    expect(
      supplementSpans('Tel +44-(0)20-7946-0958.').find(
        (s) => s.category === 'phone',
      )?.text,
    ).toBe('+44-(0)20-7946-0958')
  })
})

describe('review fix — email vs filenames', () => {
  it('still matches normal addresses, including multi-label TLDs like .co.uk', () => {
    for (const value of [
      'jane.smith@example.com',
      'info@chambers.co.uk',
      's.chen@smithjones.co.uk',
    ]) {
      expect(
        supplementSpans(`Contact ${value} now.`).find(
          (s) => s.category === 'email',
        )?.text,
      ).toBe(value)
    }
  })
})

describe('review fix — intra-supplement overlap dedupe', () => {
  it('keeps the higher-confidence span when two overlap (NI high vs sort code medium)', () => {
    const text = 'sort code AB 12 34 56 C'
    const spans = supplementSpans(text)
    const survivor = spans.find((s) => s.category === 'national_insurance')
    expect(survivor?.text).toBe('AB 12 34 56 C')
    expect(
      spans.find(
        (s) => s.category === 'account_number' && s.text === '12 34 56',
      ),
    ).toBeUndefined()
  })

  it('does not drop adjacent, non-overlapping spans (end === start)', () => {
    const spans = supplementSpans('account number 12345678 sort code 12-34-56')
    const account = spans.filter((s) => s.category === 'account_number')
    expect(account.map((s) => s.text)).toEqual(['12345678', '12-34-56'])
  })
})

describe('UK supplement — street addresses and case references', () => {
  it.each([
    '78 High Holborn, London WC1V 6XX',
    '78 High Holborn, London',
    '31B Orchard Lane',
    '24 St John’s Road, Little Wick AB1 2CD',
  ])('offers the complete address %s', (address) => {
    const prefix = 'The address is '
    expect(supplementSpans(`${prefix}${address}.`)).toMatchObject([
      {
        category: 'address',
        text: address,
        start: prefix.length,
        end: prefix.length + address.length,
        suggestion: 'redact',
      },
    ])
  })
})

describe('UK supplement — labelled identifiers', () => {
  it.each([
    ['NHS number: 943 476 5919', '943 476 5919', 'government_id'],
    ['CHI 0101701234', '0101701234', 'government_id'],
    ['UTR: 12345 67890', '12345 67890', 'government_id'],
    ['Unique Taxpayer Reference 1234567890', '1234567890', 'government_id'],
    ['Passport No. 123456789', '123456789', 'passport'],
  ] as const)('finds the identifier in "%s"', (text, found, category) => {
    expect(byCategory(supplementSpans(text))[category]).toEqual([found])
  })
})
