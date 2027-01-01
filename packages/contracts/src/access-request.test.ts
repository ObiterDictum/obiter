import { describe, expect, it } from 'bun:test'
import {
  createAccessRequestInputSchema,
  isFreeWebmailAddress,
  type CreateAccessRequestInput,
} from './access-request'

const aRequest: CreateAccessRequestInput = {
  name: 'Alex Morgan',
  email: 'alex.morgan@harringtonvale.example',
  category: 'legal_professional',
  country: 'england_and_wales',
  organisationName: 'Harrington Vale LLP',
  setUpOrganisation: true,
  acceptedTerms: true,
  acceptedPrivacyNotice: true,
  detailsAreTrue: true,
}

describe('access request submission', () => {
  it('refuses a request that has not accepted the terms', () => {
    expect(
      createAccessRequestInputSchema.safeParse({
        ...aRequest,
        acceptedTerms: false,
      }).success,
    ).toBe(false)
  })

  it('refuses a regulator number so evidence can never reach storage', () => {
    expect(
      createAccessRequestInputSchema.safeParse({
        ...aRequest,
        regulatorNumber: 'SRA-123456',
      }).success,
    ).toBe(false)
  })

  it('refuses a category that is not one of the three eligible ones', () => {
    expect(
      createAccessRequestInputSchema.safeParse({
        ...aRequest,
        category: 'journalist',
      }).success,
    ).toBe(false)
  })

  it('refuses a country outside the United Kingdom', () => {
    expect(
      createAccessRequestInputSchema.safeParse({
        ...aRequest,
        country: 'france',
      }).success,
    ).toBe(false)
  })
})

describe('free webmail addresses', () => {
  it('recognises the consumer providers the licence does not accept', () => {
    for (const domain of [
      'gmail.com',
      'googlemail.com',
      'outlook.com',
      'hotmail.co.uk',
      'live.com',
      'yahoo.co.uk',
      'icloud.com',
      'me.com',
      'aol.com',
      'proton.me',
      'protonmail.com',
      'gmx.com',
    ]) {
      expect(isFreeWebmailAddress(`alex@${domain}`), domain).toBe(true)
    }
  })

  it('compares the domain case-insensitively', () => {
    expect(isFreeWebmailAddress('Alex@GMAIL.com')).toBe(true)
  })
})
