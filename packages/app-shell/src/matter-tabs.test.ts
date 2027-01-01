import '@obiter/test-dom'
import { describe, expect, it } from 'bun:test'
import { matterTabStorageKey } from './matter-tabs'

describe('matter tabs', () => {
  it('namespaces storage per person and matter', () => {
    expect(matterTabStorageKey('usr_1', 'mtr_1')).not.toBe(
      matterTabStorageKey('usr_2', 'mtr_1'),
    )
    expect(matterTabStorageKey('usr_1', 'mtr_1')).not.toBe(
      matterTabStorageKey('usr_1', 'mtr_2'),
    )
  })
})
