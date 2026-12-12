import { describe, expect, it } from 'bun:test'
import { labelledUkIdentifiers, supplementSpans } from './index'

describe('UK review candidates', () => {
  for (const [cue, value, category] of [
    ['NHS number:', '943 476 5919', 'government_id'],
    ['CHI:', '0101901234', 'government_id'],
    ['UTR:', '12345 67890', 'government_id'],
    ['Passport No.', '987654321', 'passport'],
    ['Driving licence:', 'ABCDE901234FG9HI', 'drivers_license'],
    ['NI:', 'AB 12 34 56 C', 'national_insurance'],
    ['Sort code:', '11-22-33', 'account_number'],
    ['Account number:', '12345678', 'account_number'],
    ['IBAN:', 'GB12 TEST 1234 5678 9012 34', 'account_number'],
    ['Contact:', '07700 900123', 'phone'],
    ['Alias:', 'test+alias@example.test', 'email'],
  ])
    it(`finds the complete labelled ${cue} in a table cell`, () => {
      const text = `📄 | ${cue}\t${value} |\r\n`
      const spans = [...supplementSpans(text), ...labelledUkIdentifiers(text)]
      expect(spans).toContainEqual(
        expect.objectContaining({
          category,
          text: value,
          start: text.indexOf(value),
          end: text.indexOf(value) + value.length,
          suggestion: 'redact',
        }),
      )
    })
  it('does not infer a private identifier from citations, public premises, uncued figures or an occupation', () => {
    for (const text of [
      '[2026] UKSC 123',
      'section 12 High Court',
      'Royal Courts of Justice, Strand',
      'the only night nurse in the village',
      '1234567890',
      'Passport: 1234567890',
    ]) {
      expect(labelledUkIdentifiers(text)).toEqual([])
      expect(supplementSpans(text)).toEqual([])
    }
  })
})
