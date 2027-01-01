import { expect, test } from 'bun:test'
import { DOCUMENT_NAME_MAX_LENGTH, documentNameSchema } from './document-name'

test('document names reject blank, overlong, path and control input', () => {
  for (const name of [
    '',
    '   ',
    'a'.repeat(DOCUMENT_NAME_MAX_LENGTH + 1),
    'drafts/witness',
    'drafts\\witness',
    'line\nbreak',
    'nul\u0000byte',
  ]) {
    expect(documentNameSchema.safeParse(name).success).toBe(false)
  }
})
