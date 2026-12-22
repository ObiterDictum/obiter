export const MODEL_LABELS = [
  'PERSON',
  'ORGANISATION',
  'ADDRESS',
  'EMAIL',
  'PHONE',
  'URL',
  'IP_ADDRESS',
  'DEVICE_ID',
  'USERNAME',
  'DATE_OF_BIRTH',
  'PRIVATE_DATE',
  'PASSPORT',
  'DRIVERS_LICENSE',
  'NATIONAL_INSURANCE',
  'TAX_ID',
  'GOVERNMENT_ID',
  'NHS_NUMBER',
  'CHI_NUMBER',
  'PATIENT_ID',
  'MEDICAL_RECORD_NUMBER',
  'BANK_ACCOUNT',
  'SORT_CODE',
  'ROUTING_NUMBER',
  'PAYMENT_CARD',
  'CASE_REFERENCE',
  'CLIENT_REFERENCE',
  'SERVICE_REFERENCE',
  'SECRET',
  'HONORIFIC',
  'POST_NOMINAL',
] as const

export type ModelLabel = (typeof MODEL_LABELS)[number]

export type PiiLabel = ModelLabel | 'SSN' | 'CREDIT_CARD'

export interface Span {
  readonly start: number
  readonly end: number
  readonly label: PiiLabel
  readonly score: number
  readonly source: 'heuristic' | 'ner'
  readonly text: string
}
