import { describe, expect, it } from 'bun:test'
import { detectHeuristics } from './heuristics'

describe('detectHeuristics digit rules', () => {
  it('matches an SSN whatever separator joins its digits', () => {
    for (const text of ['123-45-6789', '123 45 6789', '123.45.6789', '123456789'])
      expect(detectHeuristics(text)).toEqual([
        expect.objectContaining({ label: 'SSN', text }),
      ])
  })

  it('covers the interior separators of an SSN so redaction replaces it whole', () => {
    expect(detectHeuristics('id 123-45-6789 end')).toEqual([
      expect.objectContaining({
        start: 3,
        end: 14,
        label: 'SSN',
        text: '123-45-6789',
      }),
    ])
  })

  it('labels a Luhn-valid sixteen-digit run as a credit card', () => {
    expect(detectHeuristics('4242424242424242')).toEqual([
      expect.objectContaining({ label: 'CREDIT_CARD' }),
    ])
  })
})

describe('detectHeuristics text rules', () => {
  it('matches an email with plus-addressing and a sub-domain', () => {
    expect(detectHeuristics('write to alex+housing@sub.example.gov now')[0]).toMatchObject(
      { label: 'EMAIL', text: 'alex+housing@sub.example.gov' },
    )
  })

  it('matches a schemeless www URL', () => {
    expect(detectHeuristics('see www.example.gov/a next')[0]).toMatchObject({
      label: 'URL',
      text: 'www.example.gov/a',
    })
  })

  it('matches an IPv4 address', () => {
    expect(detectHeuristics('from 192.168.0.1 today')[0]).toMatchObject({
      label: 'IP_ADDRESS',
      text: '192.168.0.1',
    })
  })

  it('labels a MAC address as an IP address', () => {
    expect(detectHeuristics('mac 00:1A:2B:3C:4D:5E end')[0]).toMatchObject({
      label: 'IP_ADDRESS',
      text: '00:1A:2B:3C:4D:5E',
    })
  })
})
