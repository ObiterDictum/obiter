import { describe, expect, it } from 'bun:test'
import { updateProfileInputSchema } from './account'

describe('updateProfileInputSchema', () => {
  it('drops fields the request was never allowed to set', () => {
    expect(
      updateProfileInputSchema.parse({ name: 'Ada', id: 'usr_other' }),
    ).toEqual({ name: 'Ada' })
  })
})
